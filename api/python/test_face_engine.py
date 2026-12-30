"""Lancer : .venv/bin/python -m unittest discover -s python"""
import unittest

import face_engine


class LargestFaceTest(unittest.TestCase):
    def test_keeps_the_closest_person_not_the_one_behind(self):
        # (top, right, bottom, left)
        behind = (10, 60, 50, 20)
        in_front = (40, 300, 240, 100)
        self.assertEqual(face_engine.largest_face([behind, in_front]), in_front)
        self.assertEqual(face_engine.largest_face([in_front, behind]), in_front)


class FaceModelLoadTest(unittest.TestCase):
    def test_import_does_not_use_pkg_resources(self):
        import warnings

        with warnings.catch_warnings(record=True) as caught:
            warnings.simplefilter("always")
            loaded, err = face_engine.load_face_recognition()
        self.assertIsNone(err)
        self.assertIsNotNone(loaded)
        messages = [str(item.message) for item in caught]
        self.assertFalse(any("pkg_resources" in message for message in messages), messages)


if __name__ == "__main__":
    unittest.main()
