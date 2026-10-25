import { defineComponent } from '../../engine/game-component.js';
import { SpriteSheetElement, SPRITE_ATTRS } from './sprite-sheet-element.js';

/** `<static-sprite>`: una sola celda del sheet. No usa requestAnimationFrame. */
export class StaticSprite extends SpriteSheetElement {
  static schema = {
    tag: 'static-sprite', category: 'sprite', description: 'Dibuja una celda fija de un sprite sheet.',
    attributes: {
      ...SPRITE_ATTRS,
      row: { type: 'number', default: 0, min: 0 },
      column: { type: 'number', default: 0, min: 0 },
    },
  };

  onAttributeChanged(key, value) {
    super.onAttributeChanged(key, value);
    if (key === 'row' || key === 'column') this._redraw();
  }
  _redraw() { if (this.sheetReady) this._drawCell(this._a.column, this._a.row); }
}

defineComponent(StaticSprite);
