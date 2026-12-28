// 태그 추가·수정 창
import { S, saveSettings, rebuild } from './sync.js';
import * as R from './rules.js';
import { $, esc, icon, dialog, toast } from './ui.js';
import { render } from './calendar.js';

export function openTags(after) {
  const set = R.tagSet(), before = new Map([...set.types, ...set.groups.flatMap((g) => g.tags)].map((t) => [t.id, t.name]));
  const used = new Map(), seen = new Map();
  for (const v of S.view.values()) if (v.cal === S.set.work && v.work) for (const t of [v.typeTag, ...v.tags]) if (t) { if (before.has(t)) used.set(t, (used.get(t) || 0) + 1); else if (v.tags.includes(t) && !R.badName(t)) seen.set(t, (seen.get(t) || 0) + 1); }
  const lists = [set.types, ...set.groups.map((g) => g.tags)]; let paint = '';
  const d = dialog(`<header><h2>태그 추가·수정</h2><button type="button" class="iconbtn" data-close aria-label="닫기">${icon('x')}</button></header><div class="scroll tagman" id="tM"></div>
    <footer><button type="button" data-reset>기본값으로</button><span class="grow"></span><button type="button" class="primary" data-save>저장</button></footer>`, 'edit');
  const kinds = R.TYPES.map((t) => t.id).filter((t) => !/미팅|휴가/.test(t));
  const row = (t, l, i) => `<li class="${t.off ? 'off' : ''}">
      ${l ? '' : `<button type="button" class="sw2 t${t.color ?? R.typeIndex[t.as]}" data-col="${esc(t.id)}" title="색 고르기" aria-label="${esc(t.name)} 색 고르기"><b class="tag">가</b></button>`}
      <input data-name="${l},${i}" value="${esc(t.name)}" maxlength="16" aria-label="태그 이름">
      ${l ? '' : t.custom ? `<select data-as="${i}" aria-label="집계할 유형">${kinds.map((k) => `<option ${k === t.as ? 'selected' : ''}>${k}</option>`).join('')}</select>` : `<span class="as">${t.as}</span>`}
      <small>${used.has(t.id) ? used.get(t.id) + '건' : ''}</small>
      <button type="button" class="iconbtn up" data-up="${l},${i}" ${i ? '' : 'disabled'} title="위로" aria-label="${esc(t.name)} 위로">${icon('left')}</button>
      ${t.custom ? `<button type="button" class="textbtn danger" data-rm="${l},${i}">삭제</button>` : `<button type="button" class="textbtn" data-off="${l},${i}">${t.off ? '보이기' : '숨기기'}</button>`}
      ${paint === t.id && !l ? `<div class="pal">${R.TYPES.map((_, n) => `<button type="button" class="sw2 t${n}" data-pick="${n}" aria-pressed="${(t.color ?? R.typeIndex[t.as]) === n}" aria-label="색 ${n + 1}"><b class="tag">가</b></button>`).join('')}</div>` : ''}</li>`;
  const add = (l) => `<div class="row addtag"><input data-new="${l}" maxlength="16" placeholder="${l ? '새 태그 이름' : '새 유형 이름'}" aria-label="새 태그 이름"><button type="button" data-add="${l}">${icon('plus')}추가</button></div>`;
  const draw = () => {
    const m = $('#tM', d), y = m.scrollTop;
    const found = [...seen].filter(([t]) => !lists.flat().some((x) => x.name === t || x.id === t)).sort((a, b) => b[1] - a[1]).slice(0, 12);
    m.innerHTML = `<section><h3>유형 태그</h3><p class="sub">담당자 바로 뒤에 붙습니다. 새로 만든 유형은 대시보드·주간업무보고서에서 어느 유형으로 셀지 고르세요.</p><ul>${set.types.map((t, i) => row(t, 0, i)).join('')}</ul>${add(0)}</section>
      <section><h3>세부 태그</h3><p class="sub">유형 뒤에 이 순서대로 붙습니다.</p>${set.groups.map((g, n) => `<h4>${g.label}</h4>${g.tags.length ? `<ul>${g.tags.map((t, i) => row(t, n + 1, i)).join('')}</ul>` : ''}${add(n + 1)}`).join('')}
      ${found.length ? `<h4>제목에 쓰셨지만 목록에 없는 태그</h4><div class="chips">${found.map(([t, n]) => `<button type="button" data-found="${esc(t)}">${icon('plus')}${esc(t)} ${n}</button>`).join('')}</div>` : ''}</section>
      <p class="note">이름을 바꿔도 이미 있는 일정의 제목은 그대로 두고, 예전 이름도 계속 알아봅니다. 바꾼 이름은 새로 만들거나 태그를 고친 일정부터 적힙니다. 구글 캘린더를 읽는 다른 도구(스킬·대시보드)는 바꾼 이름을 모를 수 있습니다.</p>`;
    m.scrollTop = y;
  };
  const at = (s) => { const [l, i] = s.split(',').map(Number); return [lists[l], i]; };
  const clash = (name, me) => R.badName(name) || (lists.flat().some((t) => t !== me && t.name === name) ? `'${name}'은 이미 있습니다.` : '');
  const insert = (l, name) => {
    const bad = clash(name); if (bad) { toast(bad); return false; }
    let id = name; for (let n = 2; lists.flat().some((t) => t.id === id || t.old.includes(id)); n++) id = `${name}~${n}`; // 이름은 비었어도 id가 쓰이고 있을 수 있다
    lists[l].push({ id, name, off: false, old: [], custom: true, ...(l ? {} : { as: '기타', color: null }) }); d.dataset.dirty = 1; draw(); return true;
  };
  d.addEventListener('input', (e) => { const x = e.target.dataset; if (x.name) { const [l, i] = at(x.name); l[i].name = e.target.value.trim(); d.dataset.dirty = 1; } if (x.as) { set.types[+x.as].as = e.target.value; d.dataset.dirty = 1; draw(); } });
  d.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.isComposing && e.target.dataset.new) { e.preventDefault(); $(`[data-add="${e.target.dataset.new}"]`, d).click(); } });
  d.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return; const x = b.dataset;
    if (x.add) { const i = $(`[data-new="${x.add}"]`, d); if (insert(+x.add, i.value.trim())) $(`[data-new="${x.add}"]`, d).focus(); else i.focus(); }
    else if (x.found) insert(set.groups.length, x.found);
    else if (x.up) { const [l, i] = at(x.up); [l[i - 1], l[i]] = [l[i], l[i - 1]]; d.dataset.dirty = 1; draw(); $(`[data-up="${x.up.split(',')[0]},${i - 1}"]`, d)?.focus(); }
    else if (x.off) { const [l, i] = at(x.off); l[i].off = !l[i].off; d.dataset.dirty = 1; draw(); }
    else if (x.rm) { const [l, i] = at(x.rm), t = l[i]; l.splice(i, 1); d.dataset.dirty = 1; draw(); toast(`${t.name} 태그를 지웠습니다${used.has(t.id) ? `. 일정 ${used.get(t.id)}건의 제목은 그대로입니다` : ''}`, '되돌리기', () => { l.splice(i, 0, t); draw(); }); }
    else if (x.col !== undefined) { paint = paint === x.col ? '' : x.col; draw(); }
    else if (x.pick) { set.types.find((t) => t.id === paint).color = +x.pick; paint = ''; d.dataset.dirty = 1; draw(); }
    else if ('reset' in x) {
      if (!x.sure) { b.dataset.sure = 1; b.textContent = '한 번 더 누르면 되돌립니다'; setTimeout(() => { delete b.dataset.sure; b.textContent = '기본값으로'; }, 4000); return; }
      await apply(null); toast('태그를 기본값으로 되돌렸습니다');
    } else if ('save' in x) {
      for (const [l, list] of lists.entries()) for (const [i, t] of list.entries()) { const bad = clash(t.name, t); if (bad) { toast(bad); return $(`[data-name="${l},${i}"]`, d).focus(); } }
      for (const t of lists.flat()) { const o = before.get(t.id); if (o && o !== t.name && o !== t.id && !t.old.includes(o)) t.old.push(o); t.old = t.old.filter((n) => n !== t.name); }
      await apply(R.packTags(set)); toast('태그를 저장했습니다');
    }
  });
  const apply = async (cfg) => { if (S.demo) { S.set.tags = cfg; rebuild(); render(); } else await saveSettings({ tags: cfg }); delete d.dataset.dirty; d.close(); after?.(); };
  draw();
}
