import { imageNotice, sources } from './guide.js';

// 화면을 다시 열 때도 순서를 유지하되 File의 이름·상대 경로와 화면별 URL은 보관하지 않는다.
const previews = new WeakMap();

export function mountImages(root, ctx) {
  root.innerHTML = `<div class="wrap page"><h1>실습 이미지</h1><p>${imageNotice}</p>
 ${sources.map(([title, text, status]) => `<div class="src"><h2>${title}</h2><p>${text}</p><span class="state">${status}</span></div>`).join('')}
 <label class="drop" id="drop"><input type="file" id="file" accept="image/*" multiple style="position:absolute;opacity:0;width:1px;height:1px">이미지를 끌어 놓거나 눌러서 고르세요</label><div class="thumbs" id="th"></div></div>`;
  const input = root.querySelector('#file');
  const drop = root.querySelector('#drop');
  const thumbs = root.querySelector('#th');
  const blobs = previews.get(ctx) || [];
  previews.set(ctx, blobs);
  const urls = [];

  function draw() {
    thumbs.replaceChildren(...blobs.map((blob, index) => {
      const box = root.ownerDocument.createElement('div');
      const image = root.ownerDocument.createElement('img');
      const label = root.ownerDocument.createElement('span');
      urls[index] ??= URL.createObjectURL(blob);
      image.src = urls[index];
      image.alt = label.textContent = String(index + 1);
      box.append(image, label);
      return box;
    }));
  }

  function add(files) {
    const images = files.filter(file => file.type.startsWith('image/'));
    for (const file of images) blobs.push(file.slice(0, file.size, file.type));
    draw();
    ctx.toast(images.length ? `${images.length}장을 열었습니다` : '이미지 파일이 아닙니다');
  }

  input.onchange = () => {
    const files = [...input.files];
    input.value = '';
    add(files);
  };
  drop.ondragover = event => {
    event.preventDefault();
    drop.classList.add('over');
  };
  drop.ondragleave = () => drop.classList.remove('over');
  drop.ondrop = event => {
    event.preventDefault();
    drop.classList.remove('over');
    input.value = '';
    add([...event.dataTransfer.files]);
  };
  draw();
  return {
    dispose() {
      input.onchange = drop.ondragover = drop.ondragleave = drop.ondrop = null;
      thumbs.replaceChildren();
      for (const url of urls.splice(0)) URL.revokeObjectURL(url);
    }
  };
}
