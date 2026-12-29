/* FitHouse — Japanese / English for the fixed text of the page (text written by app.js is translated there). */
(function () {
  'use strict';
  const EN = {
    '構造シミュレーター': 'Structural Simulator',
    'モジュール設計': 'Module Designer',
    'モード切替': 'Mode',
    'ギャラリー': 'Gallery',
    'つくる': 'Build',
    'パネルの寸法を変える': 'Change the panel size',
    'パネル 880×2400×120': 'Panel 880×2400×120',
    '基礎に固定': 'Anchored',
    'オンにすると、地面の上を滑らないように基礎へ固定した状態で計算します': 'When on, the form is anchored to a foundation so it cannot slide on the ground',
    '断面表示': 'Section',
    '脆弱部': 'Weak points',
    '揺らしたとき、隣のパネルとのずれが大きい弱い部分を色で表示します': 'Colours the weak points – panels that slip most against their neighbours during shaking',
    '視点をリセット': 'Reset view',
    'パネルの寸法': 'Panel size',
    '事前計算あり': 'Precomputed',
    '標準 880×2400×120': 'Standard 880×2400×120',
    '元データ 700×1900×100': 'Original 700×1900×100',
    '長辺（mm）': 'Long side (mm)',
    '厚み（mm）': 'Thickness (mm)',
    '短辺（自動）': 'Short side (auto)',
    '格子の大きさ': 'Grid module',
    '短辺は、長辺と厚みから自動で決まります（長辺＝格子×3＋厚み、短辺＝格子＋厚み）。ほぞの間隔も格子に合わせて変わります。':
      'The short side follows from the long side and the thickness (long side = 3 × grid + thickness, short side = grid + thickness). The finger-joint spacing scales with the grid.',
    '形のギャラリー': 'Form gallery',
    '形の名前': 'Name',
    '名前をつける': 'Give it a name',
    '積むブロック': 'Block to stack',
    '3×3×3マス': '3×3×3 cube',
    '3×3×1マスの板': '3×3×1 slab',
    '3×1×1マスの棒': '3×1×1 bar',
    '1マス': 'Single cell',
    '棒の向き': 'Bar direction',
    '階の分け方': 'Storeys',
    '吹き抜け': 'One tall room',
    '2階建': '2 storeys',
    '3階建': '3 storeys',
    'X方向': 'X',
    'Y方向': 'Y',
    '縦': 'Vertical',
    '（Rキーでも切替）': '(or press R)',
    '3マス単位に揃える：オフ': 'Snap to 3-cell grid: off',
    '＋ 別の塊として積む': '+ Start a separate shell',
    'パネルを割り付ける': 'Lay out panels',
    '使い方': 'How to use',
    '色の意味': 'What the colours mean',
    'つくるの使い方': 'How to use Build',
    '青と赤の意味': 'What blue and red mean',
    '表面 0 マス': 'Surface: 0 cells',
    '保存する': 'Save',
    '1つ戻す': 'Undo',
    '戻る': 'Undo',
    '進む': 'Redo',
    '1つ戻る': 'Undo',
    '1つ進む': 'Redo',
    '1つ戻る（⌘Z / Ctrl+Z）': 'Undo (⌘Z / Ctrl+Z)',
    '1つ進む（⇧⌘Z / Ctrl+Y）': 'Redo (⇧⌘Z / Ctrl+Y)',
    '新しくつくる': 'Start over',
    '3D構造ビュー': '3D structure view',
    'FitHouse 木製パネルの3D構造モデル': '3D model of the FitHouse timber panels',
    '木製パネルの3Dモデル': '3D model of the timber panels',
    'この形の説明': 'About this form',
    'ドラッグで回転 · スクロールで拡大': 'Drag to orbit · scroll to zoom',
    'ドラッグで回転 · Shift＋ドラッグで移動 · スクロールで拡大': 'Drag to orbit · Shift+drag to pan · scroll to zoom',
    '右ドラッグで回転 · Shift＋右ドラッグで移動 · ホイールで拡大': 'Right-drag to orbit · Shift+right-drag to pan · wheel to zoom',
    '組み立て順を再生': 'Play the assembly sequence',
    '組み立て順': 'Assembly',
    '組み立て順スライダー': 'Assembly step',
    '組み立て順について': 'About assembly sequence',
    '断面': 'Section',
    'X方向で切る': 'Cut along X',
    'Y方向で切る': 'Cut along Y',
    '断面の位置': 'Section position',
    '位置': 'Position',
    '断面の色': 'Section colours',
    '重なり': 'Overlap',
    'JSON読込': 'Import JSON',
    'JSONファイルから形を読み込む': 'Import a form from a JSON file',
    '視点プリセット': 'Camera presets',
    '正面': 'Front',
    '側面': 'Side',
    '真上': 'Top',
    '斜め': 'Iso',
    'ほぞのすき間（あそび）': 'Joint play (clearance)',
    '0.5mm（手加工）': '0.5 mm (hand-cut)',
    '0mm（ぴったり）': '0 mm (tight fit)',
    'ビス留め': 'Screws',
    'なし': 'None',
    'なし（摩擦のみ）': 'None (friction only)',
    '各接合1本': '1 per joint',
    '地震シミュレーション': 'Earthquake simulation',
    '計算の方法と根拠': 'Method and evidence',
    '倒れない最大の震度': 'Highest intensity survived',
    '倒れずに耐える最大の震度': 'Highest intensity it survives without collapse',
    '地震の記録': 'Earthquake record',
    '地震の記録について': 'About the records',
    '揺れの強さ（震度）': 'Shaking (JMA intensity)',
    '震度について': 'About seismic intensity',
    'シミュレーション再生': 'Play simulation',
    '再生・一時停止': 'Play / pause',
    '再生位置': 'Playback position',
    '地面の揺れ（加速度）': 'Ground acceleration',
    '動きの見え方': 'Motion scale',
    '実際の大きさ': 'True scale',
    '10倍に拡大': '×10',
    '50倍': '×50',
    '部材どうしのずれ（最大）': 'Max slip between panels',
    '揺れのあとに残ったずれ': 'Slip left after shaking',
    '形全体が地面を滑った距離': 'Sliding of the whole form',
    '地面からの浮き上がり': 'Uplift from the ground',
    '断熱材（EPS）にかかる最大の圧力': 'Peak pressure on the EPS core',
    '圧力について': 'About bearing stress',
    '地震の前に自重でずれた量': 'Settling under self-weight',
    '自重でのずれについて': 'About settling',
    '摩擦だけで支えるパネル': 'Panels held only by friction',
    '摩擦だけで支えるパネルについて': 'About friction-held panels',
    '重さ（OSB＋EPSパネル）': 'Weight (OSB + EPS panels)',
    '震度ごとの結果': 'Results by intensity',
    '判定の基準': 'How damage is graded',
    '揺れの向き': 'Shaking direction',
    'パネルどうしの摩擦係数': 'Panel-to-panel friction',
    '摩擦係数について': 'About friction',
    '標準の想定 0.40': 'Default 0.40',
    '地面（基礎）との摩擦係数': 'Friction against the ground',
    '部材数': 'Panels',
    '外形寸法（幅×奥行×高さ）': 'Overall size (W×D×H)',
    '1枚ずつ順に組めるか': 'Can be built one panel at a time',
    '参考：ゆっくり押したときの限界（簡易計算）': 'Reference: limit under slowly applied push (simplified)',
    '簡易計算について': 'About the simplified check',
    '置いただけ（自重に対する横力の割合）': 'Resting on the ground (lateral force / weight)',
    '基礎に固定（自重に対する横力の割合）': 'Anchored (lateral force / weight)',
    '崩れ方': 'Failure mode',
    '震度に直すと（標準の揺れ）': 'As JMA intensity (standard motion)',
    '閉じる': 'Close',
    '全部の震度を計算する': 'Compute every intensity',
    '解析する': 'Analyse',
    '揺れの強さ（震度）と結果': 'Shaking (JMA intensity) and result',
    '解析の根拠と指標': 'Basis of the analysis and indicators',
    'パネルを外す：オフ': 'Take out panels: off',
    'パネルを外すについて': 'About taking panels out',
    '解析の進み具合': 'Analysis progress',
    '入力する揺れについて': 'About the ground motion',
  };
  // English -> Japanese as well, so the page can be switched either way whatever language its text is in now
  // (e.g. when the page text was left in English but the app restarted in Japanese)
  const JA = {}; Object.keys(EN).forEach(k => { if (!(EN[k] in JA)) JA[EN[k]] = k; });
  const textNodes = [];
  function collect() {
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) {
      if (n.parentElement && n.parentElement.closest('script, style, #helpBody, #galleryList')) continue;
      const k = n.nodeValue.trim(); if (!k) continue;
      if (EN[k]) textNodes.push({ n, ja: k, en: EN[k] });
      else if (JA[k]) textNodes.push({ n, ja: JA[k], en: k });
    }
    document.querySelectorAll('[title], [aria-label], [placeholder]').forEach(el => {
      ['title', 'aria-label', 'placeholder'].forEach(a => {
        const v = (el.getAttribute(a) || '').trim(); if (!v) return;
        if (EN[v]) textNodes.push({ el, a, ja: v, en: EN[v] }); else if (JA[v]) textNodes.push({ el, a, ja: JA[v], en: v });
      });
    });
  }
  let ready = false;
  function apply(lang) {
    if (!ready) { collect(); ready = true; }
    for (const t of textNodes) {
      const v = lang === 'en' ? t.en : t.ja;
      if (t.n) {
        const cur = t.n.nodeValue, k = cur.trim();
        if (k === t.ja || k === t.en) t.n.nodeValue = cur.replace(k, v);      // keep surrounding spaces; leave text the app has since replaced
      } else t.el.setAttribute(t.a, v);
    }
    document.documentElement.lang = lang;
    document.title = document.documentElement.classList.contains('design') ? 'F.I.T simulator' : lang === 'en' ? 'FitHouse Structural Simulator' : 'FitHouse 構造シミュレーター';
  }
  window.FH_I18N = { apply, EN };
})();
