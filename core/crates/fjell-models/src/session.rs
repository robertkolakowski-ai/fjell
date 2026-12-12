//! Kjøregrensesnitt mot ONNX-runtime: `OnnxSession` (én verifisert modell) og `SessionFactory`
//! (åpner økter fra en `VerifiedModel`). `MockSession` brukes i tester og til integrasjon uten runtime.
//! Selve ONNX-kjøringen ligger bak featuren `onnx` (se `onnx`-modulen).

use crate::error::ModelError;
use crate::loader::VerifiedModel;
use std::sync::Mutex;

/// Flat f32-tensor i rad-major rekkefølge.
#[derive(Clone, Debug, PartialEq)]
pub struct Tensor {
    pub shape: Vec<usize>,
    pub data: Vec<f32>,
}

impl Tensor {
    pub fn new(shape: Vec<usize>, data: Vec<f32>) -> Result<Tensor, ModelError> {
        let n: usize = shape.iter().product();
        if n != data.len() {
            return Err(ModelError::BadOutputShape {
                expected: shape,
                actual: vec![data.len()],
            });
        }
        Ok(Tensor { shape, data })
    }
}

/// En åpen modell. Én inn-tensor, én ut-tensor (modellen pakkes slik at utdata følger kontrakten i `adapters`).
///
/// For modeller med flere utganger (f.eks. YuNet som har 12: cls/obj/bbox/kps × 3 skalaer),
/// brukes `run_all`. Default-implementasjonen faller tilbake til `run` (én utgang).
pub trait OnnxSession: Send + Sync {
    fn run(&self, input: &Tensor) -> Result<Tensor, ModelError>;

    /// Kører modellen og returnerer **alle** utganger i rekkefølge. Default: wrappes `run`
    /// i en én-elements vektor (for enkle modeller med én utgang).
    fn run_all(&self, input: &Tensor) -> Result<Vec<Tensor>, ModelError> {
        Ok(vec![self.run(input)?])
    }
}

/// Åpner økter. Implementeres av runtime-integrasjonen; får bare verifiserte modeller.
pub trait SessionFactory: Send + Sync {
    fn open(&self, model: &VerifiedModel) -> Result<Box<dyn OnnxSession>, ModelError>;
}

/// Fabrikk uten runtime: svarer alltid `RuntimeUnavailable`. Standard når featuren `onnx` er av.
#[derive(Clone, Copy, Debug, Default)]
pub struct NoRuntime;

impl SessionFactory for NoRuntime {
    fn open(&self, _model: &VerifiedModel) -> Result<Box<dyn OnnxSession>, ModelError> {
        Err(ModelError::RuntimeUnavailable)
    }
}

/// Mock: returnerer en fast tensor (eller feil) og husker siste inndata.
pub struct MockSession {
    result: Result<Tensor, ModelError>,
    last_input: Mutex<Option<Tensor>>,
}

impl MockSession {
    pub fn returning(output: Tensor) -> MockSession {
        MockSession {
            result: Ok(output),
            last_input: Mutex::new(None),
        }
    }
    pub fn failing(err: ModelError) -> MockSession {
        MockSession {
            result: Err(err),
            last_input: Mutex::new(None),
        }
    }
    pub fn last_input(&self) -> Option<Tensor> {
        self.last_input.lock().ok().and_then(|g| g.clone())
    }
}

impl OnnxSession for MockSession {
    fn run(&self, input: &Tensor) -> Result<Tensor, ModelError> {
        if let Ok(mut g) = self.last_input.lock() {
            *g = Some(input.clone());
        }
        self.result.clone()
    }
}

impl<T: OnnxSession + ?Sized> OnnxSession for std::sync::Arc<T> {
    fn run(&self, input: &Tensor) -> Result<Tensor, ModelError> {
        (**self).run(input)
    }
}

/// Fabrikk som gir ut en delt `MockSession` (for tester).
pub struct MockFactory(pub std::sync::Arc<MockSession>);

impl SessionFactory for MockFactory {
    fn open(&self, _model: &VerifiedModel) -> Result<Box<dyn OnnxSession>, ModelError> {
        Ok(Box::new(self.0.clone()))
    }
}

#[cfg(feature = "onnx")]
pub mod onnx {
    //! Ekte ONNX-kjøring med `tract` (vei A, MODELLER.md §9). Ren Rust, ingen native DLL.
    //! Kjøremotoren lastes som en plan fra de verifiserte modelbytesene; intet nettverk.
    use super::*;
    use tract_onnx::prelu::*;
    use tract_ndarray::Array;

    /// Fabrikk som åpner tract-planer over verifiserte modeller.
    #[derive(Clone, Copy, Debug, Default)]
    pub struct OnnxFactory;

    impl SessionFactory for OnnxFactory {
        fn open(&self, model: &VerifiedModel) -> Result<Box<dyn OnnxSession>, ModelError> {
            let plan = load_plan(model.bytes())?;
            Ok(Box::new(TractSession { plan }))
        }
    }

    /// Laster ONNX-bytes som en optimert tract-plan.
    fn load_plan(
        bytes: &[u8],
    ) -> Result<SimplePlan<TypedFact, Box<dyn Operator>, Graph<TypedFact, Box<dyn Operator>>>, ModelError>
    {
        let model = tract_onnx::onnx()
            .parse_into_plan(bytes)
            .map_err(|e| ModelError::SessionOpen(e.to_string()))?
            .into_optimized()
            .map_err(|e| ModelError::SessionOpen(e.to_string()))?;
        SimplePlan::<TypedFact, Box<dyn Operator>, Graph<TypedFact, Box<dyn Operator>>>::for_plan(model)
            .map_err(|e| ModelError::SessionOpen(e.to_string()))
    }

    /// Én åpen tract-plan. Kjøres med `run` på `&self` (send+sync).
    struct TractSession {
        plan: SimplePlan<TypedFact, Box<dyn Operator>, Graph<TypedFact, Box<dyn Operator>>>,
    }

    impl OnnxSession for TractSession {
        fn run(&self, input: &Tensor) -> Result<Tensor, ModelError> {
            // Tensor (flat f32, row-major) → tract TValue.
            let arr = Array::from_shape_vec(input.shape.clone(), input.data.clone())
                .map_err(|e| ModelError::Run(format!("input shape: {e}")))?;
            let input_tv: TValue = arr.into();

            let outputs = self
                .plan
                .run(&[input_tv])
                .map_err(|e| ModelError::Run(e.to_string()))?;
            let out = outputs
                .into_iter()
                .next()
                .ok_or(ModelError::BadOutputShape {
                    expected: vec![1],
                    actual: vec![],
                })?;

            // TValue → flat Tensor (row-major, som kontrakten i adapters forventer).
            let view = out
                .to_array_view::<f32>()
                .map_err(|e| ModelError::Run(e.to_string()))?;
            let shape = view.shape().to_vec();
            let data: Vec<f32> = view.iter().cloned().collect();
            Tensor::new(shape, data)
        }

        fn run_all(&self, input: &Tensor) -> Result<Vec<Tensor>, ModelError> {
            let arr = Array::from_shape_vec(input.shape.clone(), input.data.clone())
                .map_err(|e| ModelError::Run(format!("input shape: {e}")))?;
            let input_tv: TValue = arr.into();

            let outputs = self
                .plan
                .run(&[input_tv])
                .map_err(|e| ModelError::Run(e.to_string()))?;

            outputs
                .into_iter()
                .map(|out| {
                    let view = out
                        .to_array_view::<f32>()
                        .map_err(|e| ModelError::Run(e.to_string()))?;
                    let shape = view.shape().to_vec();
                    let data: Vec<f32> = view.iter().cloned().collect();
                    Ok(Tensor::new(shape, data)?)
                })
                .collect()
        }
    }
}
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tensor_validates_length() {
        assert!(Tensor::new(vec![1, 3], vec![0.0; 3]).is_ok());
        assert!(Tensor::new(vec![1, 3], vec![0.0; 2]).is_err());
    }

    #[test]
    fn mock_records_input() {
        let s = MockSession::returning(Tensor::new(vec![1, 1], vec![1.0]).unwrap());
        let i = Tensor::new(vec![1], vec![2.0]).unwrap();
        assert!(s.run(&i).is_ok());
        assert_eq!(s.last_input(), Some(i));
    }

    #[test]
    fn no_runtime_fails() {
        let f = NoRuntime;
        let m = test_verified_model();
        assert!(matches!(
            f.open(&m),
            Err(fjell_models::ModelError::Unavailable)
        ));
    }

    #[cfg(feature = "onnx")]
    #[test]
    fn onnx_factory_fails_closed_on_garbage() {
        // Gyldige manifest-verifiseringer er tatt i `loader`; her tester vi at en
        // ikke-ONNX-buffer ikke åpnes — vei A kan ikke skru på grunn av en kastet fil.
        let m = test_verified_model();
        let f = OnnxFactory;
        assert!(matches!(
            f.open(&m),
            Err(fjell_models::ModelError::SessionOpen(_))
        ));
    }

    /// Slagtest: gyldig manifest over vilkårlige bytes (passer verifisering).
    fn test_verified_model() -> fjell_models::VerifiedModel {
        use fjell_models::{ModelManifest, Purpose};
        let bytes = b"this is definitely not an onnx model".to_vec();
        let hash = blake3::hash(&bytes).to_hex();
        let manifest = ModelManifest {
            name: "test".into(),
            purpose: Purpose::Face,
            version: "test".into(),
            blake3: hash.to_string(),
            bytes: bytes.len() as u64,
            license: "Apache-2.0".into(),
            source_url: None,
            file: "model.onnx".into(),
            input_shape: vec![1, 3, 112, 112],
            output_shape: vec![0],
            embedding_dim: 128,
            input_mean: 0.0,
            input_std: 1.0,
        };
        fjell_models::verify_bytes(manifest, bytes).expect("test manifest")
    }
}
