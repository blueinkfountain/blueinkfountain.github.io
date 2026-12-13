"""Check the ink calibration on a pulled PDF: python scripts/check_ink_scale.py <pdf>
Run with the project venv: .venv/bin/python scripts/check_ink_scale.py untexed/261213_test/Arbitrary.pdf"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import fitz
import build_untexed_records as b

b.initialize_ink_calibration()
d = fitz.open(sys.argv[1])
for i, p in enumerate(d):
    m = b.page_ink_mask(p)
    print(i, round(p.rect.width), "x", round(p.rect.height), "scale", round(b.page_render_scale(p), 3),
          m.shape, round(b.ink_percent(int(m.sum())), 3))
