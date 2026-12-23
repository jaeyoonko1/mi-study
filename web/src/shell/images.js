const sources = [
  ['합성 결함', '조명과 센서 조건으로 만든 영상입니다. 결함 위치를 정확히 알아 채점할 수 있습니다.', '지금 사용 가능'],
  ['공개 데이터셋', '라이선스와 출처를 확인한 웨이퍼·표면 결함 영상만 넣습니다.', '구현 단계에서 추가'],
  ['내 폴더', 'PC의 이미지를 골라 바로 엽니다. 결함 위치를 표시하면 채점에도 쓸 수 있습니다.', '아래에서 미리보기'],
  ['회사 이미지', '로컬 실험에서만 쓰고 외부 전송 기능을 모두 막습니다. 기록에는 파일 이름 대신 번호만 남깁니다.', '로컬 전용']
];

// 화면을 다시 열 때도 순서를 유지하되 File의 이름·상대 경로와 화면별 URL은 보관하지 않는다.
const previews = new WeakMap();

export function mountImages(root, ctx) {
  root.innerHTML = `<div class="wrap page"><h1>실습 이미지</h1><p>이미지 출처마다 쓸 수 있는 범위를 나눕니다. 이 화면에서 연 파일은 브라우저 밖으로 나가지 않습니다.</p>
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
