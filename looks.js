// 꾸미기. 차림새는 숫자 목록 하나로 적는다. 저장할 때와 온라인으로 보낼 때 모두 이 모양을 쓴다
const CLOTH = ['#23364f', '#b13a2a', '#e9e4d8', '#1f1e22', '#2f6b46', '#d9a520', '#7a3f7d', '#3d86b8', '#e58aa5', '#8a8f96'];
export const PARTS = [
  { key: 'top', name: '윗옷', list: ['조끼와 셔츠', '티셔츠', '츄리닝', '난닝구', '하와이안 셔츠', '예비군복'] },
  { key: 'topColor', name: '윗옷 색', colors: CLOTH, names: ['남색', '빨강', '흰색', '검정', '초록', '노랑', '보라', '하늘색', '분홍', '회색'] },
  { key: 'pants', name: '바지 색', colors: ['#2b2a2e', '#3d4654', '#26374f', '#6b563c', '#8a8f96', '#d8cfba', '#5a2323', '#35503d'], names: ['검정', '짙은 회색', '남색', '갈색', '회색', '베이지', '자주', '녹색'] },
  { key: 'shoes', name: '신발', list: ['구두', '운동화', '삼선 슬리퍼'] },
  { key: 'hair', name: '머리 모양', list: ['짧은 머리', '바가지 머리', '뽀글이 파마', '긴 머리', '묶은 머리', '대머리'] },
  { key: 'hairColor', name: '머리 색', colors: ['#17110e', '#2a1a12', '#6b3d1f', '#c99a4b', '#8f8b86', '#a83222', '#3a5fa8', '#d77fa0'], names: ['검정', '흑갈색', '갈색', '금발', '흰머리', '빨강', '파랑', '분홍'] },
  { key: 'skin', name: '피부색', colors: ['#f0c8a4', '#dba583', '#c08a63', '#93613f', '#5f3d28'], names: ['1번', '2번', '3번', '4번', '5번'] },
  { key: 'face', name: '얼굴', list: ['없음', '안경', '선글라스', '콧수염'] },
  { key: 'hat', name: '머리에 쓰는 것', list: ['없음', '야구모자', '수건'] },
  { key: 'cue', name: '큐 색', colors: ['#241310', '#5a1c18', '#16324d', '#1f5a3a', '#d8b03a', '#efe9dc', '#7a3f9d', '#e0679a'], names: ['고동색', '자주', '남색', '초록', '금색', '흰색', '보라', '분홍'] },
];
const size = p => (p.list || p.colors).length;
export const DEFAULT = [[0, 0, 0, 0, 0, 0, 1, 0, 0, 0], [1, 1, 1, 0, 0, 1, 1, 0, 0, 1]];
// 받은 값이 이상하면 null
export const openLook = v => Array.isArray(v) && v.length === PARTS.length && v.every((n, i) => Number.isInteger(n) && n >= 0 && n < size(PARTS[i])) ? [...v] : null;
export const randomLook = () => PARTS.map(p => Math.floor(Math.random() * size(p)));
// 고른 번호를 이름과 색으로 바꾼다
export const readLook = v => Object.fromEntries(PARTS.map((p, i) => [p.key, p.colors ? p.colors[v[i]] : v[i]]));
export const hides = v => ({ topColor: v[0] === 3 || v[0] === 5, pants: v[0] === 2 || v[0] === 5 });
