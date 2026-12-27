// 클릭한 곳에 있는 "한 덩어리"를 찾습니다. 평면, 구, 토러스가 함께 씁니다.
//
// 고르게 퍼져 있을 때 이웃이 평균 1개인 거리 r을 잡습니다: π r² = 넓이 / N.
//   (1) r 안에 이웃이 crowd개 이상이면 빽빽한 입자입니다. (평균 밀도의 약 crowd배)
//   (2) 클릭한 곳에서 r 안의 빽빽한 입자에서 시작해, r 안의 빽빽한 이웃으로 이어 가며 모읍니다.
//   (3) 빽빽하지 않아도 덩어리의 빽빽한 입자와 r 안에 있으면 가장자리로 넣습니다.
// 이렇게 모은 것이 전체의 share 이상이면 덩어리에 든 입자를 1로 표시해 돌려주고, 아니면 null입니다.
//
// gap2(i, j): 두 입자 사이 거리의 제곱,  from2(i): 클릭한 곳까지 거리의 제곱
export const CLUMP = { crowd: 6, share: 0.5 };

export function clump(n, area, gap2, from2, { crowd, share } = CLUMP) {
  const r2 = area / (Math.PI * n), near = Array.from({ length: n }, () => []);
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (gap2(i, j) < r2) { near[i].push(j); near[j].push(i); }
  const dense = (i) => near[i].length >= crowd;
  let first = -1, best = r2;
  for (let i = 0; i < n; i++) if (dense(i) && from2(i) < best) { first = i; best = from2(i); }
  if (first < 0) return null;
  const inside = new Uint8Array(n), queue = [first];
  inside[first] = 1;
  for (const i of queue) {
    if (!dense(i)) continue;
    for (const j of near[i]) if (!inside[j]) { inside[j] = 1; queue.push(j); }
  }
  return queue.length >= share * n ? inside : null;
}
