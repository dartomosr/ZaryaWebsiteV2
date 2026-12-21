import { syntaxTree } from '@codemirror/language';
import { StateField } from '@codemirror/state';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';
import { AuthError } from '@zarya/auth';
import { apiBaseUrl } from '../api.js';
import { getPreview } from '../media/index.js';

/** @param {string} source */
export function mediaId(source) {
  try {
    const base = new URL(apiBaseUrl());
    const url = new URL(source, base);
    const match = /^\/api\/images\/([^/]+)$/.exec(url.pathname);
    if (
      !match ||
      url.origin !== base.origin ||
      url.search ||
      url.hash ||
      url.username ||
      url.password
    ) {
      return null;
    }
    return decodeURIComponent(match[1]);
  } catch {
    return null;
  }
}

/** @param {string} value */
function unescapeLabel(value) {
  return value.replace(/\\([\\[\]*_\x60"])/g, '$1');
}

class Photo extends WidgetType {
  /** @param {string} id @param {string} alt @param {string} caption @param {()=>void} deny */
  constructor(id, alt, caption, deny) {
    super();
    this.id = id;
    this.alt = alt;
    this.caption = caption;
    this.deny = deny;
  }
  /** @param {Photo} other */
  eq(other) {
    return (
      this.id === other.id &&
      this.alt === other.alt &&
      this.caption === other.caption
    );
  }
  /** @param {EditorView} view */
  toDOM(view) {
    const figure = document.createElement('figure');
    figure.className = 'md-photo';
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Загрузка фото…';
    button.setAttribute('aria-label', 'Редактировать изображение ' + this.alt);
    button.onclick = () => {
      view.dispatch({
        selection: { anchor: view.posAtDOM(figure) },
        scrollIntoView: true,
      });
      view.focus();
    };
    figure.append(button);
    if (this.caption) {
      const label = document.createElement('figcaption');
      label.textContent = this.caption;
      figure.append(label);
    }
    const request = new AbortController();
    let url = '';
    cleanups.set(figure, () => {
      request.abort();
      if (url) {
        URL.revokeObjectURL(url);
      }
    });
    getPreview(this.id, request.signal)
      .then((blob) => {
        if (request.signal.aborted) {
          return;
        }
        const image = new Image();
        image.alt = this.alt;
        image.onload = () => {
          view.requestMeasure();
        };
        image.onerror = () => {
          button.textContent = 'Фото недоступно';
        };
        url = URL.createObjectURL(blob);
        image.src = url;
        button.replaceChildren(image);
      })
      .catch((reason) => {
        if (request.signal.aborted) {
          return;
        }
        if (reason instanceof AuthError && [401, 403].includes(reason.status)) {
          this.deny();
          return;
        }
        button.textContent = 'Фото недоступно';
      });
    return figure;
  }
  /** @param {HTMLElement} dom */
  destroy(dom) {
    cleanups.get(dom)?.();
  }
}

// CodeMirror может сохранить DOM старого эквивалентного виджета.
const cleanups = /** @type {WeakMap<HTMLElement,()=>void>} */ (new WeakMap());
const hidden = Decoration.replace({});
class Bullet extends WidgetType {
  toDOM() {
    const mark = document.createElement('span');
    mark.textContent = '•';
    mark.className = 'md-bullet';
    return mark;
  }
}
const bullet = Decoration.replace({ widget: new Bullet() });
const styles = new Map([
  ['StrongEmphasis', 'md-bold'],
  ['Emphasis', 'md-italic'],
  ['Link', 'md-link'],
  ['Blockquote', 'md-quote'],
]);

/** @param {import('@codemirror/state').EditorState} state @param {()=>void} deny */
export function decorate(state, deny) {
  const ranges =
    /** @type {import('@codemirror/state').Range<Decoration>[]} */ ([]);
  const { from: start, to: end } = state.selection.main;
  syntaxTree(state).iterate({
    enter({ node, from, to, name }) {
      const active = start <= to && end >= from;
      const style = styles.get(name);
      if (style) {
        ranges.push(Decoration.mark({ class: style }).range(from, to));
      }
      if (name.startsWith('ATXHeading')) {
        ranges.push(
          Decoration.mark({ class: 'md-heading md-h' + name.at(-1) }).range(
            from,
            to,
          ),
        );
      }
      if (name === 'Image') {
        const url = node.getChild('URL');
        const line = state.doc.lineAt(from);
        if (
          !active &&
          url &&
          line.from === from &&
          line.to === to &&
          node.parent?.from === from &&
          node.parent.to === to
        ) {
          const id = mediaId(state.sliceDoc(url.from, url.to));
          const title = node.getChild('LinkTitle');
          const close = node.getChildren('LinkMark')[1];
          if (id && close) {
            const alt = unescapeLabel(state.sliceDoc(from + 2, close.from));
            let caption;
            if (title) {
              caption = unescapeLabel(
                state.sliceDoc(title.from + 1, title.to - 1),
              );
            } else {
              caption = '';
            }
            ranges.push(
              Decoration.replace({
                block: true,
                widget: new Photo(id, alt, caption, deny),
              }).range(from, to),
            );
          }
        }
        return false;
      }
      if (active) {
        return;
      }
      if (name === 'ListItem' && node.parent?.name === 'BulletList') {
        const mark = node.getChild('ListMark');
        if (mark) {
          ranges.push(bullet.range(mark.from, mark.to));
        }
      }
      if (name === 'Link' && node.getChild('URL')) {
        const close = node.getChildren('LinkMark')[1];
        if (close && close.from > from + 1) {
          ranges.push(
            hidden.range(from, from + 1),
            hidden.range(close.from, to),
          );
        }
      }
      if (
        name === 'StrongEmphasis' ||
        name === 'Emphasis' ||
        name.startsWith('ATXHeading') ||
        name === 'Blockquote'
      ) {
        let marker = 'EmphasisMark';
        if (name === 'Blockquote') {
          marker = 'QuoteMark';
        } else if (name.startsWith('ATXHeading')) {
          marker = 'HeaderMark';
        }
        for (const child of node.getChildren(marker)) {
          let space;
          if (
            child.from === from &&
            state.sliceDoc(child.to, child.to + 1) === ' '
          ) {
            space = 1;
          } else {
            space = 0;
          }
          ranges.push(hidden.range(child.from, child.to + space));
        }
      }
    },
  });
  return Decoration.set(ranges, true);
}

/** @param {()=>void} deny */
export function livePreview(deny) {
  return StateField.define({
    create(state) {
      return decorate(state, deny);
    },
    update(previous, tr) {
      if (
        !tr.docChanged &&
        !tr.selection &&
        syntaxTree(tr.startState) === syntaxTree(tr.state)
      ) {
        return previous;
      }
      return decorate(tr.state, deny);
    },
    provide: (field) => {
      return EditorView.decorations.from(field);
    },
  });
}
