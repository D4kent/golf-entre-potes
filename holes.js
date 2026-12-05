// Parcours : terrain logique 600 x 1000 (portrait).
// poly = contour du green (murs) ; blocks = obstacles [x,y,w,h] ; bumpers = [x,y,r]
// sand / water / ice = [x,y,w,h] ; slopes = {r:[x,y,w,h], f:[fx,fy], boost?:true}
// portals = {a:[x,y], b:[x,y]} (aller simple a -> b)
// movers : {type:'mill', cx, cy, len, speed} ou {type:'slide', x,y,w,h, ax,ay, period}
(function () {
  const H = (o) => Object.assign({ blocks: [], bumpers: [], sand: [], water: [], ice: [], slopes: [], portals: [], movers: [] }, o);
  const prairie = [
    H({ name: "Mise en jambe", par: 2, poly: [[190,110],[410,110],[410,900],[190,900]], start: [300,820], cup: [300,200] }),
    H({ name: "Le Coude", par: 3, poly: [[80,110],[300,110],[300,600],[520,600],[520,900],[80,900]], start: [450,800], cup: [190,210],
        sand: [[150,380,150,80]] }),
    H({ name: "Le Flipper", par: 3, poly: [[80,100],[520,100],[520,920],[80,920]], start: [300,840], cup: [300,190],
        bumpers: [[190,420,26],[410,420,26],[300,540,30],[190,660,26],[410,660,26],[300,320,22]] }),
    H({ name: "Le Moulin", par: 3, poly: [[160,90],[440,90],[440,940],[160,940]], start: [300,860], cup: [300,170],
        blocks: [[160,560,105,26],[335,560,105,26]], movers: [{type:'mill', cx:300, cy:400, len:118, speed:1.25}] }),
    H({ name: "Le Zigzag", par: 4, poly: [[60,90],[540,90],[540,940],[60,940]], start: [130,870], cup: [130,165],
        blocks: [[60,700,350,24],[190,470,350,24],[60,240,350,24]], bumpers: [[480,580,18]], sand: [[440,110,94,90]] }),
    H({ name: "Le Diamant", par: 3, poly: [[300,80],[550,500],[300,940],[50,500]], start: [300,850], cup: [300,175],
        blocks: [[235,435,130,130]], bumpers: [[150,500,18],[450,500,18]] })
  ];
  const plage = [
    H({ name: "Le Lac", par: 3, poly: [[60,90],[540,90],[540,940],[60,940]], start: [160,860], cup: [170,190],
        bumpers: [[470,250,20]], sand: [[420,620,114,70]], water: [[60,380,350,190]] }),
    H({ name: "La Pente", par: 3, poly: [[110,90],[490,90],[490,940],[110,940]], start: [300,860], cup: [420,180],
        sand: [[116,120,130,90]], slopes: [{r:[110,290,380,420], f:[-430,0]}] }),
    H({ name: "La Lagune", par: 3, poly: [[80,90],[520,90],[520,930],[80,930]], start: [300,850], cup: [300,200],
        water: [[80,420,170,120],[350,420,170,120]], sand: [[150,170,90,80],[360,170,90,80]], bumpers: [[300,650,20]] }),
    H({ name: "Les Dunes", par: 4, poly: [[60,90],[330,90],[330,380],[540,380],[540,940],[270,940],[270,640],[60,640]],
        start: [420,860], cup: [175,170], sand: [[380,520,130,80],[90,420,150,90]], bumpers: [[300,510,16]] }),
    H({ name: "Le Ponton", par: 3, poly: [[60,90],[540,90],[540,940],[60,940]], start: [300,860], cup: [300,170],
        water: [[60,300,190,420],[350,300,190,420]], bumpers: [[300,510,16]], sand: [[200,780,200,50]] }),
    H({ name: "Le Grand Final", par: 4, poly: [[60,90],[540,90],[540,950],[60,950]], start: [300,880], cup: [300,150],
        bumpers: [[300,270,22]], sand: [[410,160,124,70]], water: [[60,380,195,150],[345,380,195,150]],
        movers: [{type:'slide', x:240, y:660, w:120, h:24, ax:170, ay:0, period:3.2}] })
  ];
  const glacier = [
    H({ name: "La Patinoire", par: 2, poly: [[150,100],[450,100],[450,920],[150,920]], start: [300,840], cup: [300,190],
        ice: [[150,300,300,450]], bumpers: [[300,520,22],[215,380,14],[385,380,14]] }),
    H({ name: "Le Portail", par: 3, poly: [[60,90],[540,90],[540,940],[60,940]], start: [150,860], cup: [430,175],
        blocks: [[60,480,480,30]], portals: [{a:[450,740], b:[150,330]}], ice: [[60,560,480,120]] }),
    H({ name: "Glissade", par: 3, poly: [[80,90],[520,90],[520,940],[80,940]], start: [200,860], cup: [200,170],
        ice: [[80,350,440,300]], slopes: [{r:[80,350,360,300], f:[380,0]}], water: [[440,370,80,260]] }),
    H({ name: "Le Labyrinthe", par: 4, poly: [[60,90],[540,90],[540,940],[60,940]], start: [110,870], cup: [480,175],
        blocks: [[60,760,380,22],[160,600,380,22],[60,440,380,22],[160,280,380,22]],
        ice: [[60,622,480,138]], portals: [{a:[490,530], b:[110,180]}] }),
    H({ name: "Les Moulins", par: 3, poly: [[150,90],[450,90],[450,940],[150,940]], start: [300,870], cup: [300,160],
        ice: [[150,450,300,100]],
        movers: [{type:'mill', cx:300, cy:660, len:112, speed:1.4}, {type:'mill', cx:300, cy:330, len:112, speed:-1.7}] }),
    H({ name: "Le Sommet", par: 4, poly: [[60,90],[540,90],[540,950],[60,950]], start: [300,880], cup: [300,150],
        water: [[60,560,200,120]], ice: [[260,560,280,120]], sand: [[230,190,140,50]],
        bumpers: [[150,300,20],[450,300,20]],
        slopes: [{r:[60,720,480,80], f:[0,-520], boost:true}],
        movers: [{type:'slide', x:240, y:420, w:120, h:24, ax:180, ay:0, period:2.6}] })
  ];
  prairie.forEach(h => h.theme = 'prairie');
  plage.forEach(h => h.theme = 'plage');
  glacier.forEach(h => h.theme = 'glacier');
  window.HOLES = [...prairie, ...plage, ...glacier];
  const r = (a, b) => Array.from({ length: b - a }, (_, i) => a + i);
  window.WORLDS = [
    { name: 'La Prairie', theme: 'prairie', icon: '🌿', levels: r(0, 6) },
    { name: 'La Plage', theme: 'plage', icon: '🏝️', levels: r(6, 12) },
    { name: 'Le Glacier', theme: 'glacier', icon: '❄️', levels: r(12, 18) }
  ];
  window.HOLE_SETS = { prairie: r(0, 6), plage: r(6, 12), glacier: r(12, 18), tour: r(0, 18), express: [0, 6, 12] };
})();
