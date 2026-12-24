"""scripts/build_works.py: 임시 저장소의 Works 폴더로 갱신해 봅니다."""
from contextlib import redirect_stderr, redirect_stdout
from datetime import date
import importlib.util
from io import StringIO
from pathlib import Path
import shutil
import tempfile
import unittest

import fitz
import yaml

SCRIPT = Path(__file__).resolve().parents[1] / 'scripts/build_works.py'
spec = importlib.util.spec_from_file_location('build_works', SCRIPT)
build_works = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build_works)


def make_pdf(path, sections, day='20260102'):
    doc = fitz.open()
    for title in sections:
        page = doc.new_page()
        page.insert_text((50, 80), 'Theorem 1.1.', fontname='hebo')
        page.insert_text((50, 120), 'Theorem 1.1 is used here.', fontname='helv')
    doc.set_toc([[1, title, n] for n, title in enumerate(sections, 1)])
    doc.set_metadata({'creationDate': f"D:{day}000000+09'00'", 'producer': 'xdvipdfmx'})
    doc.save(path)
    doc.close()
    return path


class BuildWorksTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        (self.root / 'docs/Works').mkdir(parents=True)
        (self.root / '_data').mkdir()
        (self.root / 'docs/Works/Scalar-ODE.html').write_text('---\ntitle: Scalar ODE\n---\n')

    def put(self, name, sections=('Actions', 'Orbits'), day='20260102'):
        path = self.root / 'Works' / name
        path.parent.mkdir(parents=True, exist_ok=True)
        return make_pdf(path, sections, day)

    def run_main(self):
        out = StringIO()
        with redirect_stdout(out), redirect_stderr(out):
            code = build_works.main(['--root', str(self.root)])
        return code, out.getvalue()

    def page(self, slug):
        return self.root / f'docs/Works/{slug}.md'

    def data(self, slug):
        return yaml.safe_load(build_works.split_page(self.page(slug).read_text())[0])

    def groups(self):
        return yaml.safe_load((self.root / '_data/works.yml').read_text())

    def snapshot(self):
        return {p: p.read_bytes() for d in ('docs', 'assets', '_data') for p in (self.root / d).rglob('*') if p.is_file()}

    def test_folders_become_subject_and_topic(self):
        self.put('Algebra/Group/Semi-direct_product.pdf')
        self.put('2. Analysis/Measure_Theory/Riesz.pdf')
        self.put('1. Topology/Compactness/Tychonoff.pdf')
        (self.root / 'Works/Algebra/Group/Semi-direct_product.tex').write_text('secret')
        code, text = self.run_main()
        self.assertEqual(code, 0, text)
        page = self.data('semi-direct-product')
        self.assertEqual([page[k] for k in ('title', 'subject', 'topic', 'pages', 'statements')],
                         ['Semi-direct product', 'Algebra', 'Group', 2, 2])
        topic, subject = self.data('topics/algebra/group'), self.data('topics/algebra')
        self.assertEqual([page['parent'], page['grand_parent']], [topic['title'], topic['parent']])
        self.assertEqual([topic['parent'], topic['grand_parent'], subject['parent']], [subject['title'], 'Works', 'Works'])
        self.assertTrue((self.root / page['pdf'].lstrip('/')).is_file())
        self.assertEqual(self.groups(), [{'subject': 'Topology', 'topics': ['Compactness']},
                                         {'subject': 'Analysis', 'topics': ['Measure Theory']},
                                         {'subject': 'Algebra', 'topics': ['Group']}])
        self.assertFalse([p for p in self.snapshot() if p.suffix == '.tex'])

    def test_second_run_changes_nothing(self):
        self.put('Algebra/Group/A.pdf')
        self.run_main()
        before = self.snapshot()
        self.assertIn('바뀐 문서가 없습니다', self.run_main()[1])
        self.assertEqual(self.snapshot(), before)

    def test_replacing_keeps_my_edits(self):
        self.put('Algebra/Group/Orbit.pdf')
        self.run_main()
        page = self.page('orbit')
        page.write_text(page.read_text().replace('title: Orbit', 'title: My orbit\nsubtitle: Mine', 1)
                        .replace('"Orbits"', '"Orbits of $G$"')
                        .replace(f'updated: {date.today()}', 'updated: 2020-01-01') + 'My introduction.\n')
        self.put('Algebra/Group/Orbit.pdf', ['Actions', 'Stabilizers', 'Orbits'], '20260305')
        self.assertIn('교체', self.run_main()[1])
        data = self.data('orbit')
        self.assertEqual((data['title'], data['subtitle'], data['pages'], str(data['updated'])),
                         ('My orbit', 'Mine', 3, str(date.today())))
        self.assertEqual([o['title'] for o in data['outline']], ['Actions', 'Stabilizers', 'Orbits of $G$'])
        self.assertTrue(page.read_text().endswith('My introduction.\n'))

    def test_move_and_delete(self):
        self.put('Algebra/Group/A.pdf')
        self.put('Algebra/Group/B.pdf')
        self.run_main()
        self.page('a').write_text(self.page('a').read_text().replace(f'updated: {date.today()}', 'updated: 2020-01-01'))
        (self.root / 'Works/Algebra/Ring').mkdir()
        shutil.move(self.root / 'Works/Algebra/Group/A.pdf', self.root / 'Works/Algebra/Ring/A.pdf')
        (self.root / 'Works/Algebra/Group/B.pdf').unlink()
        code, text = self.run_main()
        self.assertEqual(code, 0, text)
        self.assertEqual(self.data('a')['topic'], 'Ring')
        self.assertEqual(str(self.data('a')['updated']), '2020-01-01')
        self.assertTrue(self.page('topics/algebra/ring').exists())
        self.assertFalse(self.page('topics/algebra/group').exists())
        self.assertFalse(self.page('b').exists() or (self.root / 'assets/works/b.pdf').exists())
        self.assertTrue((self.root / 'docs/Works/Scalar-ODE.html').exists())

    def test_menu_titles_never_repeat_along_a_branch(self):
        self.put('Topology:Compactness:Compactness.pdf')
        self.put('Topology:Topology:Topology.pdf')
        self.assertEqual(self.run_main()[0], 0)
        for doc, topic in (('compactness', 'topics/topology/compactness'), ('topology', 'topics/topology/topology')):
            titles = [self.data(p)['title'] for p in (doc, topic, 'topics/topology')]
            self.assertEqual(len(set(titles)), 3, titles)

    def test_missing_folder_does_not_delete_everything(self):
        self.put('Algebra/Group/A.pdf')
        self.run_main()
        before = self.snapshot()
        shutil.rmtree(self.root / 'Works')
        self.assertEqual(self.run_main()[0], 1)
        self.assertEqual(self.snapshot(), before)

    def test_problem_files_change_nothing(self):
        self.put('Algebra/Group/A.pdf')
        self.run_main()
        before = self.snapshot()
        for name in ('Algebra/Ring/a.pdf', 'Algebra/Group/Scalar_ODE.pdf', 'Algebra/Group/군.pdf'):
            extra = self.put(name)
            self.assertEqual(self.run_main()[0], 1, name)
            extra.unlink()
        broken = self.root / 'Works/Algebra/Group/Broken.pdf'
        broken.write_text('not a pdf')
        self.assertEqual(self.run_main()[0], 1)
        self.assertEqual(self.snapshot(), before)

    def test_flat_file_with_slashes_in_its_finder_name(self):
        self.put('Algebra:Galois_Theory:Fixed_Field.pdf')
        code, text = self.run_main()
        self.assertEqual(code, 0, text)
        page = self.data('fixed-field')
        self.assertEqual([page[k] for k in ('title', 'subject', 'topic')], ['Fixed Field', 'Algebra', 'Galois Theory'])
        (self.root / 'Works/Algebra:Galois_Theory:Fixed_Field.pdf').rename(self.root / 'Works/Algebra:Field:Fixed_Field.pdf')
        self.assertIn('이동', self.run_main()[1])
        self.assertEqual(self.data('fixed-field')['topic'], 'Field')

    def test_pdf_at_wrong_depth_is_skipped_and_reported(self):
        self.put('Algebra/Group/A.pdf')
        self.put('Algebra/Loose.pdf')
        code, text = self.run_main()
        self.assertEqual(code, 0)
        self.assertIn('건너뜀  Algebra/Loose.pdf', text)
        self.assertFalse(self.page('loose').exists())


if __name__ == '__main__':
    unittest.main()
