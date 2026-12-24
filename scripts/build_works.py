"""로컬 Works 폴더의 PDF로 블로그의 Works를 갱신합니다.

Finder에서 파일 이름을 이렇게 적어 Works 폴더에 넣습니다. 하위 폴더는 필요 없습니다.

    Algebra/Group/Semi-direct_product.pdf
    분야    주제  제목

넣은 뒤 ./update-works.sh 를 실행하면 추가, 교체, 이동, 삭제가 반영됩니다.
PDF만 읽습니다. .tex 등 다른 파일은 무시하며, Works 폴더 자체는 Git에 올라가지 않습니다.
커밋과 push는 하지 않습니다.
"""
import argparse
from datetime import date
from pathlib import Path
import re
import shutil
import subprocess
import sys
import unicodedata

import fitz
import yaml

GENERATED = ('pdf', 'source', 'created', 'updated', 'pages', 'statements', 'outline')
MARK = '# 아래는 PDF에서 읽은 값입니다 (scripts/build_works.py)'
STATEMENT = re.compile(r'\s*(Theorem|Lemma|Definition|Proposition|Corollary)\s+\d+(\.\d+)*')


class WorkError(Exception):
    """사용자에게 그대로 보여줄 오류."""


def split_page(text):
    match = re.match(r'\A---\s*\n(.*?)\n---[ \t]*(?:\n|$)', text, re.S)
    if not match:
        raise WorkError('페이지 앞부분(front matter)을 읽을 수 없습니다.')
    return match[1], text[match.end():]


def load_pages(root):
    """docs/Works의 {경로: front matter} 목록."""
    pages = {}
    for path in sorted((root / 'docs').rglob('*.md')):
        try:
            head, _ = split_page(path.read_text(encoding='utf-8'))
            data = yaml.safe_load(head)
        except (WorkError, yaml.YAMLError):
            continue
        if isinstance(data, dict):
            pages[path] = data
    return pages


def raw_outline(doc):
    items = []
    for level, title, page in doc.get_toc():
        title = ' '.join(title.split())
        if title and title not in [i['title'] for i in items]:
            items.append({'title': title, 'page': max(page, 1), 'level': min(level, 3)})
    return items


def read_pdf(path):
    """PDF 한 개에서 페이지에 표시할 값을 읽습니다."""
    try:
        doc = fitz.open(path)
    except Exception as exc:
        raise WorkError(f'PDF를 열 수 없습니다: {path} ({exc})') from exc
    with doc:
        if not doc.is_pdf:
            raise WorkError(f'PDF 파일이 아닙니다: {path}')
        statements = 0
        for page in doc:
            for block in page.get_text('dict')['blocks']:
                for line in block.get('lines', []):
                    spans = [s for s in line['spans'] if s['text'].strip()]
                    if spans and 'bold' in spans[0]['font'].lower() and STATEMENT.match(spans[0]['text']):
                        statements += 1
        meta = {}
        if 'PDFium' in (doc.metadata.get('producer') or ''):
            meta['source'] = 'handwritten'
        # 처음 올릴 때는 PDF가 만들어진 날. 교체할 때는 페이지에 적힌 날짜를 그대로 씁니다.
        stamp = re.search(r'(\d{4})(\d{2})(\d{2})', doc.metadata.get('creationDate') or '')
        meta['created'] = date(*map(int, stamp.groups())) if stamp else date.today()
        meta['pages'] = doc.page_count
        if statements:
            meta['statements'] = statements
        outline = raw_outline(doc)
        if outline:
            meta['outline'] = outline
        return meta


def dump(data):
    lines = []
    for key, value in data.items():
        if key == 'outline':
            lines.append('outline:')
            for item in value:
                title = yaml.safe_dump(item['title'], allow_unicode=True, default_style='"', width=10000).strip()
                lines.append(f"  - {{title: {title}, page: {item['page']}, level: {item['level']}}}")
        else:
            lines.append(yaml.safe_dump({key: value}, allow_unicode=True, width=10000).strip())
    return '\n'.join(lines)


def write_meta(head, meta):
    """사람이 쓴 front matter 줄은 그대로 두고, 자동 생성 값만 새로 씁니다."""
    kept, skipping = [], False
    for line in head.split('\n'):
        key = re.match(r'([A-Za-z_]+):', line)
        if line == MARK:
            continue
        if key:
            skipping = key[1] in GENERATED
        elif line and not line[0].isspace() and not line.startswith('- '):
            skipping = False
        if not skipping and line.strip():
            kept.append(line)
    ordered = {k: meta[k] for k in GENERATED if k in meta}
    return '\n'.join([*kept, MARK, dump(ordered)])


def keep_edited_titles(new, old_raw, old_page):
    """목차 제목을 손으로 고쳤다면(예: 수식) 새 버전에도 이어서 씁니다."""
    edited = {raw['title']: shown['title'] for raw, shown in zip(old_raw, old_page)
              if raw['title'] != shown['title']} if len(old_raw) == len(old_page) else {}
    for item in new:
        item['title'] = edited.get(item['title'], item['title'])
    return new


def slugify(title):
    text = unicodedata.normalize('NFKD', title).encode('ascii', 'ignore').decode()
    return re.sub(r'[^a-z0-9]+', '-', re.sub(r"['’]", '', text.lower())).strip('-')


def label(name):
    """폴더나 파일 이름을 화면에 쓸 이름으로 바꿉니다. "1. Linear_Algebra" -> "Linear Algebra"."""
    name = unicodedata.normalize('NFC', name)
    name = re.sub(r'^(\d+\.)+\d*[ _]+', '', name)
    return ' '.join(name.replace('_', ' ').split())


def natural(name):
    return [int(part) if part.isdigit() else part.lower() for part in re.split(r'(\d+)', name)]


def name_parts(folder, path):
    """[분야, 주제, 파일 이름]. macOS는 Finder에서 이름에 쓴 "/"를 디스크에 ":"로 저장합니다."""
    return path.relative_to(folder).as_posix().replace(':', '/').split('/')


def shown(folder, path):
    return '/'.join(name_parts(folder, path))


def scan(folder):
    """([문서], [건너뛴 PDF]): 문서는 분야, 주제, 파일 이름 순서입니다."""
    found, skipped = [], []
    for path in folder.rglob('*'):
        parts = name_parts(folder, path)
        if path.suffix.lower() != '.pdf' or not path.is_file() or any(p.startswith('.') for p in parts):
            continue
        (found if len(parts) == 3 and all(label(p) for p in parts) else skipped).append(path)
    found.sort(key=lambda p: [natural(part) for part in name_parts(folder, p)])
    items, slugs = [], {}
    for path in found:
        subject, topic, name = name_parts(folder, path)
        title = label(Path(name).stem)
        slug = slugify(title)
        if not slug:
            raise WorkError(f'주소로 쓸 영문 이름이 필요합니다. 파일 이름을 영문으로 바꿔 주세요: {shown(folder, path)}')
        if slug in slugs:
            raise WorkError(f'제목이 같은 문서가 두 개입니다. 하나의 이름을 바꿔 주세요:'
                            f'\n  {shown(folder, slugs[slug])}\n  {shown(folder, path)}')
        slugs[slug] = path
        items.append({'path': path, 'subject': label(subject), 'topic': label(topic), 'title': title, 'slug': slug})
    return items, sorted(skipped)


# 사이드바 테마는 제목으로 부모를 찾습니다. 분야 "Algebra"와 주제 "Compactness"가 같은 이름의 문서나
# Works-Old 메뉴와 섞이지 않도록, 분야와 주제 페이지의 제목 끝에 보이지 않는 문자(U+200B)를 붙입니다.
def subject_title(subject):
    return subject + '\u200b'


def topic_title(topic):
    return topic + '\u200b\u200b'


def topic_pages(docs, groups):
    """{경로: 내용}: 사이드바의 분야와 주제 메뉴가 되는 페이지."""
    pages = {}

    def put(path, name, head):
        if not all(path.relative_to(docs / 'topics').with_suffix('').parts) or path.stem in ('', '.md'):
            raise WorkError(f'분야와 주제 이름에는 영문이나 숫자가 필요합니다: {name}')
        if path in pages:
            raise WorkError(f'주소가 같아지는 분야나 주제가 있습니다. 이름을 바꿔 주세요: {name}')
        pages[path] = (f'---\n# scripts/build_works.py가 만듭니다. 직접 고치지 마세요.\nlayout: default\n{dump(head)}\n'
                       'has_children: true\nhas_toc: false\nsearch_exclude: true\n---\n'
                       '{% include work_tree.html subject=page.subject topic=page.topic %}\n')

    for number, group in enumerate(groups, 1):
        subject = group['subject']
        put(docs / 'topics' / f'{slugify(subject)}.md', subject,
            {'title': subject_title(subject), 'parent': 'Works', 'nav_order': number, 'subject': subject})
        for order, topic in enumerate(group['topics'], 1):
            put(docs / 'topics' / slugify(subject) / f'{slugify(topic)}.md', f'{subject}/{topic}',
                {'title': topic_title(topic), 'parent': subject_title(subject), 'grand_parent': 'Works',
                 'nav_order': order, 'subject': subject, 'topic': topic})
    return pages


def set_line(head, key, value):
    line = dump({key: value})
    if re.search(rf'^{key}:', head, re.M):
        return re.sub(rf'^{key}:.*$', lambda _: line, head, count=1, flags=re.M)
    return f'{head}\n{line}'


def build(root):
    """(바뀐 내용 목록, 바뀐 경로, 건너뛴 PDF). 모든 PDF를 먼저 읽은 뒤에만 파일을 씁니다."""
    folder, docs, pdfs = root / 'Works', root / 'docs/Works', root / 'assets/works'
    published = {p.stem: p for p, d in load_pages(root).items()
                 if p.parent == docs and d.get('layout') == 'work'}
    items, skipped = scan(folder) if folder.is_dir() else ([], [])
    if not items:
        if published:
            raise WorkError(f'{folder} 에서 문서를 찾지 못했습니다. 이미 올린 문서가 모두 지워지는 것을 막기 위해 멈춥니다.')
        raise WorkError(f'올릴 문서가 없습니다. Works 폴더에 PDF를 넣고 이름을 이렇게 적어 주세요:\n  Algebra/Group/Semi-direct_product.pdf'
                        + ''.join(f'\n  이름이 맞지 않음: {shown(folder, p)}' for p in skipped))

    writes, copies, log, groups = {}, {}, [], []
    for order, item in enumerate(items, 1):
        slug, name = item['slug'], f"{item['subject']} > {item['topic']} > {item['title']}"
        page, target = docs / f'{slug}.md', pdfs / f'{slug}.pdf'
        old = page.read_text(encoding='utf-8') if slug in published else None
        if old is None:
            clash = [p for p in docs.glob('*') if p.is_file() and p.stem.lower() == slug]
            if clash:
                raise WorkError(f'{clash[0].relative_to(root)} 와 주소가 겹칩니다. 파일 이름을 바꿔 주세요: {shown(folder, item["path"])}')
            head, body = '\n'.join(['layout: work', dump({'title': item['title']}), 'has_children: false']), ''
        else:
            head, body = split_page(old)
        data = yaml.safe_load(head)
        moved = old is not None and (data.get('subject'), data.get('topic')) != (item['subject'], item['topic'])
        for key, value in (('has_children', False), ('parent', topic_title(item['topic'])),
                           ('grand_parent', subject_title(item['subject'])),
                           ('subject', item['subject']), ('topic', item['topic']), ('nav_order', order)):
            head = set_line(head, key, value)
        same = old is not None and target.is_file() and target.read_bytes() == item['path'].read_bytes()
        if not same:
            meta = {'pdf': f'/assets/works/{slug}.pdf', **read_pdf(item['path'])}
            meta['created'] = data.get('created') or meta['created']
            if meta.get('outline') and data.get('outline') and target.is_file():
                with fitz.open(target) as before:
                    keep_edited_titles(meta['outline'], raw_outline(before), data['outline'])
            head = write_meta(head, meta)
            copies[target] = item['path']
            log.append(('추가' if old is None else '교체', name))
        if moved:
            log.append(('이동', name))
        text = f'---\n{head}\n---\n{body}'
        if text != old:
            writes[page] = text
        if not groups or groups[-1]['subject'] != item['subject']:
            groups.append({'subject': item['subject'], 'topics': []})
        if item['topic'] not in groups[-1]['topics']:
            groups[-1]['topics'].append(item['topic'])

    order_file = root / '_data/works.yml'
    listing = ('# scripts/build_works.py가 Works 폴더를 보고 만듭니다. 직접 고치지 마세요.\n'
               + yaml.safe_dump(groups, allow_unicode=True, sort_keys=False))
    if not order_file.is_file() or order_file.read_text(encoding='utf-8') != listing:
        writes[order_file] = listing

    menu = topic_pages(docs, groups)
    writes.update({p: text for p, text in menu.items() if not p.is_file() or p.read_text(encoding='utf-8') != text})
    removed = [p for p in sorted((docs / 'topics').rglob('*.md')) if p not in menu]
    for slug in sorted(set(published) - {i['slug'] for i in items}):
        removed += [p for p in (published[slug], pdfs / f'{slug}.pdf') if p.is_file()]
        log.append(('삭제', slug))

    pdfs.mkdir(parents=True, exist_ok=True)
    for target, source in copies.items():
        shutil.copyfile(source, target)
    for path, text in writes.items():
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding='utf-8')
    for path in removed:
        path.unlink()
    return log, [*copies, *writes], removed, [shown(folder, p) for p in skipped]


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--root', type=Path, default=Path(__file__).resolve().parents[1], help=argparse.SUPPRESS)
    root = parser.parse_args(argv).root.resolve()
    try:
        log, changed, removed, skipped = build(root)
    except WorkError as exc:
        print(exc, file=sys.stderr)
        return 1
    if (root / '.git').exists():
        if changed:
            subprocess.run(['git', 'add', '--', *map(str, changed)], cwd=root, check=True)
        if removed:
            subprocess.run(['git', 'rm', '-q', '--cached', '--ignore-unmatch', '--', *map(str, removed)], cwd=root, check=True)
    for kind, name in log:
        print(f'{kind}  {name}')
    for path in skipped:
        print(f'건너뜀  {path} (이름이 분야/주제/제목.pdf 형식이 아닙니다)')
    print('커밋하고 push하면 게시됩니다.' if changed or removed else '바뀐 문서가 없습니다.')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
