import {drawConsolidation} from 'bys/smart-overlay.js';
import {clock, price} from './zone-data.js';

const color = {up:'#26a69a', down:'#ef5350', selected:'#ffd166', correct:'#81f3b4', level:'#90a9cc'};
const square = 32;

export class AcademyChart {
  constructor(host, label) {
    this.canvas = document.createElement('canvas');
    this.canvas.setAttribute('aria-label', label);
    this.canvas.tabIndex = 0;
    this.canvas.style.cssText = 'display:block;width:100%;height:100%;touch-action:pan-y';
    host.append(this.canvas);
    this.observer = new ResizeObserver(() => this.draw());
    this.observer.observe(host);
    this.canvas.addEventListener('pointerdown', event => this.pointerDown(event));
    this.canvas.addEventListener('pointermove', event => this.pointerMove(event));
    this.canvas.addEventListener('pointerup', event => this.pointerUp(event));
    this.canvas.addEventListener('pointercancel', () => {this.pointer = null; this.draw();});
    this.canvas.addEventListener('keydown', event => this.keyDown(event));
  }

  update(rows, view = {}) {
    this.rows = rows;
    this.view = view;
    this.canvas.style.touchAction = view.moveStop ? 'none' : 'pan-y';
    this.canvas.tabIndex = view.select ? 0 : -1;
    this.draw();
  }

  point(event) {
    const rect = this.canvas.getBoundingClientRect();
    return {x:event.clientX - rect.left, y:event.clientY - rect.top};
  }

  pointerDown(event) {
    if (!this.layout || !event.isPrimary || event.button !== 0) return;
    const {x, y} = this.point(event);
    const g = this.layout;
    if (x < g.left || x >= g.right || y < g.top || y > g.bottom) return;
    const stop = this.view.lines?.find(line => line.id === 'sl');
    const drag = !!(this.view.moveStop && stop && Math.abs(y - g.y(stop.value)) < 14);
    this.pointer = {x, y, drag, id:event.pointerId};
    if (drag) this.canvas.setPointerCapture(event.pointerId);
  }

  pointerMove(event) {
    if (!this.pointer?.drag || this.pointer.id !== event.pointerId) return;
    this.pointer.value = this.layout.valueAt(this.point(event).y);
    this.draw();
  }

  pointerUp(event) {
    const pointer = this.pointer;
    if (!pointer || pointer.id !== event.pointerId) return;
    this.pointer = null;
    const {x, y} = this.point(event);
    const g = this.layout;
    if (pointer.drag) {
      this.draw();
      if (pointer.value !== undefined) this.view.moveStop(pointer.value);
    } else if (Math.hypot(x - pointer.x, y - pointer.y) < 10 && y >= g.top && y <= g.bottom) {
      const row = g.bars[Math.floor((x - g.left) / g.step)];
      if (row) this.view.select?.(row);
    }
  }

  keyDown(event) {
    const bars = this.layout?.bars;
    if (!this.view?.select || !bars?.length || !['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    event.preventDefault();
    const current = bars.findIndex(b => b.time === this.view.selected);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? bars.length - 1
      : current < 0 ? bars.length - 1 : current + (event.key === 'ArrowLeft' ? -1 : 1);
    this.view.select(bars[Math.max(0, Math.min(bars.length - 1, next))]);
  }

  draw() {
    const canvas = this.canvas;
    const {width:w, height:h} = canvas.getBoundingClientRect();
    if (!w || !h || !this.rows?.length) return;
    const scale = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext('2d');
    ctx.scale(scale, scale);
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);

    const left = 9, right = w - 61, top = this.view?.smartZone ? 50 : 14, bottom = h - 29;
    const view = this.view;
    const bars = this.rows.slice(-(view.window ?? (w < 430 ? 17 : 26)));
    const candleRight=this.view.smartZone?Math.max(left+40,right-105):right;
    const step = Math.min(42, (candleRight - left) / bars.length);
    const values = bars.flatMap(b => [b.high, b.low]).concat(view.lines?.map(line => line.value) ?? []);
    const low = Math.min(...values), high = Math.max(...values);
    const pad = Math.max(0.10, (high - low) * 0.1);
    const span = high - low + 2 * pad;
    const x = i => left + (i + 0.5) * step;
    const y = value => bottom - (value - low + pad) / span * (bottom - top);
    const valueAt = py => low - pad + (bottom - py) / (bottom - top) * span;
    this.layout = {bars, step, left, right, top, bottom, y, valueAt};

    const levels = [...(view.lines ?? [])];
    if (view.level !== undefined) levels.unshift({value:view.level, color:color.level, label:'Livello'});
    const guideRows = levels.map(item => ({
      ...item, py:y(item.id === 'sl' ? this.pointer?.value ?? item.value : item.value),
    })).filter(item => item.py >= top && item.py <= bottom).sort((a,b) => a.py - b.py);
    let nextLabelRow = top;
    for (const item of guideRows) {
      item.labelY = Math.max(item.py, nextLabelRow);
      nextLabelRow = item.labelY + 13;
    }
    if (guideRows.at(-1)?.labelY > bottom) {
      let limit = bottom;
      for (const item of [...guideRows].reverse()) {
        item.labelY = Math.min(item.labelY, limit);
        limit = item.labelY - 13;
      }
    }

    ctx.font = '11px system-ui';
    ctx.textBaseline = 'middle';
    ctx.strokeStyle = '#3a444c';
    ctx.fillStyle = '#c9d1da';
    ctx.lineWidth = 1;
    ctx.setLineDash([3, 4]);
    for (let py = top + square; py < bottom; py += square) {
      this.line(ctx, left, py, right, py);
      if (guideRows.every(item => Math.abs(py - item.labelY) >= 13)) ctx.fillText(price(valueAt(py)), right + 5, py);
    }
    for (let px = right - square; px > left; px -= square) this.line(ctx, px, top, px, bottom);
    ctx.setLineDash([]);
    this.line(ctx, right, top, right, bottom);
    this.line(ctx, left, bottom, right, bottom);

    const zg={bars,ms:bars.length>1?bars[1].time-bars[0].time:60000,step,left,top,bottom,candleRight,y};
    drawConsolidation(ctx,zg,view);
    const labelEvery = Math.max(1, Math.ceil(51 / step));
    bars.forEach((b, i) => {
      const px = x(i);
      if (i % labelEvery === 0) {
        ctx.fillStyle = '#c9d1da';
        ctx.fillText(clock(b.time), Math.max(left, px - 14), bottom + 15);
      }

      const selected = b.time === view.selected, correct = b.time === view.correct;
      if (selected || correct) {
        ctx.fillStyle = correct ? '#103c26' : '#3f350d';
        ctx.fillRect(px - step / 2 + 1, top, Math.max(3, step - 2), bottom - top);
      }
      const ink = b.close >= b.open ? color.up : color.down;
      const bodyWidth = Math.max(3, Math.min(step * 0.62, 18));
      const bodyTop = Math.min(y(b.open), y(b.close));
      const bodyHeight = Math.max(2, Math.abs(y(b.close) - y(b.open)));
      ctx.strokeStyle = ink;
      ctx.fillStyle = ink;
      this.line(ctx, px, y(b.high), px, y(b.low));
      ctx.fillRect(px - bodyWidth / 2, bodyTop, bodyWidth, bodyHeight);
      if (selected || correct) {
        ctx.strokeStyle = selected ? color.selected : color.correct;
        ctx.strokeRect(px - step / 2 + 2, top + 1, Math.max(2, step - 4), bottom - top - 2);
        if (selected && correct) {
          ctx.fillStyle = color.correct;
          ctx.fillRect(px - step / 2 + 4, top + 4, Math.max(2, step - 8), 3);
        }
      }
      for (const mark of view.marks ?? []) {
        if (mark.time !== b.time) continue;
        ctx.fillStyle = mark.color;
        ctx.fillRect(px - 3, mark.edge === 'bottom' ? bottom - 7 : top + 1, 6, 6);
      }
    });

    if(view.smartZone){
      const z=view.smartZone;ctx.fillStyle='#f6d34a';ctx.font='11px system-ui';ctx.fillText('SMART ZONE · '+z.text,left+2,15,w-20);ctx.fillStyle='#94a3b8';ctx.fillText('SIMULAZIONE · dati sintetici',left+2,32,w-20);
      const labels=[];drawConsolidation(ctx,zg,view,labels);let lastY=top-45;
      for(const label of labels.slice(0,3).sort((a,b)=>a.center-b.center)){const py=Math.min(bottom-39,Math.max(top,label.center,lastY+44));lastY=py;ctx.fillStyle='#000';ctx.fillRect(candleRight+1,py-2,103,42);ctx.fillStyle=label.color;ctx.font='10px system-ui';ctx.fillText(label.title.startsWith('SMART ZONE')?(label.title.includes('supporto')?'Supporto':'Resistenza'):label.title,candleRight+4,py+5,98);ctx.font='bold 12px system-ui';ctx.fillText(label.detail,candleRight+4,py+20,98);ctx.font='9px system-ui';ctx.fillText(label.status||'',candleRight+4,py+33,98);}
    }
    for (const item of guideRows) {
      const {py, labelY} = item;
      ctx.strokeStyle = item.color;
      ctx.setLineDash([5, 4]);
      this.line(ctx, left, py, right, py);
      ctx.setLineDash([]);
      ctx.fillStyle = item.color;
      ctx.fillText(price(valueAt(py)), right + 5, labelY);
      ctx.fillText(item.label, left + 4, Math.max(top + 6, labelY - 8));
    }
  }

  line(ctx, x1, y1, x2, y2) {
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  destroy() {
    this.observer.disconnect();
  }
}
