---
layout: default
title: Home
nav_order: 1
---
{%- comment -%} 내용은 _data/home.yml에 있습니다. {%- endcomment -%}
{%- assign me = site.data.home -%}
<canvas class="home-flock" aria-hidden="true"></canvas>
<script type="module" src="{{ '/assets/home/flock.mjs' | relative_url }}"></script>
<div class="home" markdown="0">
  <h1>Blueink’s Math Blog</h1>
  <p class="home-intro">{{ me.intro }}</p>

  {% if me.reading.size > 0 %}
  <h2 id="reading">Reading</h2>
  {% include home_items.html items=me.reading %}
  {% endif %}

  {% if me.interests.size > 0 %}
  <h2 id="interests">Interests</h2>
  {% include home_items.html items=me.interests %}
  {% endif %}

  {% if me.cv.size > 0 %}
  <h2 id="cv">CV</h2>
  {% for block in me.cv %}
  <h3 class="home-cv-section">{{ block.section }}</h3>
  {% include home_items.html items=block.items %}
  {% endfor %}
  {% endif %}
</div>
