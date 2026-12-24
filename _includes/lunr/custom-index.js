// LaTeX 문서의 목차도 검색되도록 본문에 합칩니다.
if (docs[i].outline) docs[i].content = [docs[i].content, docs[i].outline].join(' ').trim();
