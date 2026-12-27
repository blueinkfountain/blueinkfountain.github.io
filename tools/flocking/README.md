# Cucker–Smale 실험

평면, 3차원, 구면, 토러스, 8자(종수 2) 위에서 같은 모형을 돌려 속력이 언제 유지되는지 봅니다.
척력, 결합력, 속력을 유지하는 항은 없습니다. 블로그에는 올라가지 않습니다.

## 화면으로 보기

저장소 맨 위에서 실행한 뒤 브라우저로 엽니다.

```sh
python3 -m http.server 8000
```

- 평면 <http://localhost:8000/tools/flocking/#plane>
- 3차원 <http://localhost:8000/tools/flocking/#space>
- 구면 <http://localhost:8000/tools/flocking/#sphere>
- 토러스 <http://localhost:8000/tools/flocking/#torus>
- 8자 <http://localhost:8000/tools/flocking/#eight>

## 여러 조건을 한꺼번에

```sh
node tools/flocking/run.mjs torus outer length 0.6,1.2,1.8,2.4,3
node tools/flocking/run.mjs eight random K 0.5,1,2 n=60 repeat=5
```

순서는 공간, 처음 상태, 바꿀 값의 이름, 값들이고 결과는 CSV입니다.

## 파일

- `assets/flocking/model.mjs`: 모형. `spaces.mjs`: 공간마다의 거리, 평행이동, 측지선. `starts.mjs`: 처음 상태
- `assets/flocking/*-table.mjs`: 토러스와 8자의 측지선 표. 모양(R, r)을 바꾸면 다시 만들어야 합니다.

표 다시 만들기 (`tools/flocking/tables`에서, OpenMP를 쓰는 C 컴파일러와 Python의 numpy, scipy, scikit-image가 필요합니다):

```sh
gcc -O3 -march=native -fopenmp solve.c -o solve -lm
./solve torus 48 t48.bin
python3 mesh.py 0.09 eight_0.09.txt && ./solve eight_0.09.txt e09.bin
python3 pack.py 48 0.09
```

R과 r은 `solve.c`, `mesh.py`, `pack.py`에 같은 값으로 적혀 있습니다.
