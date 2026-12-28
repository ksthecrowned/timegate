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


if __name__ == "__main__":
    unittest.main()
