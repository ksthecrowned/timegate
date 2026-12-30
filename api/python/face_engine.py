#!/usr/bin/env python3
import importlib.util
import io
import json
import struct
import sys
import types
from pathlib import Path

# Same limit as the API: a phone photo easily weighs 3 to 8 MB.
MAX_IMAGE_BYTES = 12 * 1024 * 1024
# 800px is enough for kiosk face verify; smaller images decode and encode faster on CPU.
MAX_IMAGE_DIM = 800

# face_recognition_models still resolves these files through pkg_resources, which
# Setuptools warns about and plans to remove. The engine points at the same files.
FACE_MODEL_FILES = {
    "pose_predictor_model_location": "shape_predictor_68_face_landmarks.dat",
    "pose_predictor_five_point_model_location": "shape_predictor_5_face_landmarks.dat",
    "face_recognition_model_location": "dlib_face_recognition_resnet_model_v1.dat",
    "cnn_face_detector_model_location": "mmod_human_face_detector.dat",
}


def install_face_model_paths() -> None:
    """Expose model paths without importing face_recognition_models."""
    if "face_recognition_models" in sys.modules:
        return
    spec = importlib.util.find_spec("face_recognition_models")
    if spec is None or not spec.origin:
        return
    models_dir = Path(spec.origin).resolve().parent / "models"
    module = types.ModuleType("face_recognition_models")
    for attr, filename in FACE_MODEL_FILES.items():
        path = models_dir / filename
        if not path.is_file():
            raise FileNotFoundError(f"face model missing: {path}")
        setattr(module, attr, lambda model_path=str(path): model_path)
    sys.modules["face_recognition_models"] = module


def load_face_recognition():
    try:
        install_face_model_paths()
        import face_recognition  # type: ignore
        return face_recognition, None
    except Exception as exc:
        return None, f"face_recognition import failed: {exc}"


def load_rgb_image(data: bytes):
    import numpy as np
    from PIL import Image, ImageOps

    pil = Image.open(io.BytesIO(data))
    pil.draft("RGB", (MAX_IMAGE_DIM * 2, MAX_IMAGE_DIM * 2))  # cheaper JPEG decode
    pil = ImageOps.exif_transpose(pil)  # phones store portraits sideways
    pil = pil.convert("RGB")
    if max(pil.size) > MAX_IMAGE_DIM:
        pil.thumbnail((MAX_IMAGE_DIM, MAX_IMAGE_DIM))
    return np.array(pil)


def face_area(loc):
    return (loc[2] - loc[0]) * (loc[1] - loc[3])


def largest_face(locations):
    """Closest person to the camera — not someone standing behind."""
    return max(locations, key=face_area)


def embed_image(face_recognition, data: bytes) -> dict:
    if not data:
        return {"error": "empty image bytes"}
    if len(data) > MAX_IMAGE_BYTES:
        return {"error": "image too large"}
    try:
        image = load_rgb_image(data)
        locations = face_recognition.face_locations(image, model="hog")
        if not locations:
            return {"error": "no face detected"}
        encodings = face_recognition.face_encodings(
            image,
            known_face_locations=[largest_face(locations)],
            num_jitters=0,
        )
        if not encodings:
            return {"error": "no face detected"}
        areas = sorted((face_area(loc) for loc in locations), reverse=True)
        second = areas[1] / areas[0] if len(areas) > 1 else 0
        return {"embedding": encodings[0].tolist(), "second_face": round(second, 3)}
    except Exception as exc:
        return {"error": f"embedding extraction failed: {exc}"}


def write_response(obj: dict) -> None:
    sys.stdout.write(json.dumps(obj) + "\n")
    sys.stdout.flush()


def run_once() -> int:
    face_recognition, err = load_face_recognition()
    if err:
        write_response({"error": err})
        return 1
    data = sys.stdin.buffer.read()
    result = embed_image(face_recognition, data)
    write_response(result)
    return 0 if "embedding" in result else 1


def run_server() -> int:
    face_recognition, err = load_face_recognition()
    if err:
        write_response({"error": err})
        return 1
    write_response({"ready": True})
    while True:
        header = sys.stdin.buffer.read(4)
        if not header or len(header) < 4:
            break
        length = struct.unpack(">I", header)[0]
        if length == 0 or length > MAX_IMAGE_BYTES:
            # The image bytes are still in the pipe: stop, the API starts a new worker.
            write_response({"error": "invalid image length"})
            break
        data = sys.stdin.buffer.read(length)
        if len(data) < length:
            write_response({"error": "truncated image bytes"})
            break
        write_response(embed_image(face_recognition, data))
    return 0


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--server":
        raise SystemExit(run_server())
    raise SystemExit(run_once())
