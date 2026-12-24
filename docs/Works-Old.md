---
layout: default
title: Works-Old
has_children: true
nav_order: 7
nav_exclude: true
has_toc: false
---
{%- comment -%} 이전 Works의 임시 보관 페이지입니다. 문서 주소는 예전 그대로입니다. {%- endcomment -%}
<div class="works-index" markdown="0">
  <h1>Works-Old</h1>
  {% assign subjects = site.pages | where: "parent", page.title | sort: "nav_order" %}
  {% for subject in subjects %}
  <section class="work-subject">
    <h2 class="no_toc"><a href="{{ subject.url | relative_url }}">{{ subject.title }}</a></h2>
    {% include work_old_catalog.html subject=subject.title %}
  </section>
  {% endfor %}
</div>
