---
layout: default
title: Works
has_children: true
nav_order: 3
has_toc: false
---
{%- comment -%} 로컬 Works 폴더에 PDF를 넣고 ./update-works.sh를 실행하면 갱신됩니다. {%- endcomment -%}
{%- assign works = site.pages | where: "layout", "work" | where: "parent", "Works" | sort: "nav_order" -%}
<div class="works-index" markdown="0">
  <h1>Works</h1>
  {% if works.size == 0 %}<p>No documents yet.</p>{% endif %}
  {% for group in site.data.works %}
  {% assign in_subject = works | where: "subject", group.subject %}
  {% if in_subject.size > 0 %}
  <section class="work-subject">
    <h2 class="no_toc">{{ group.subject }}</h2>
    {% for topic in group.topics %}
    {% assign in_topic = in_subject | where: "topic", topic %}
    {% if in_topic.size > 0 %}
    <section class="work-topic">
      <h3 class="no_toc">{{ topic }}</h3>
      <ul class="work-rows">
        {% for w in in_topic %}{% include work_row.html work=w %}{% endfor %}
      </ul>
    </section>
    {% endif %}
    {% endfor %}
  </section>
  {% endif %}
  {% endfor %}
</div>
