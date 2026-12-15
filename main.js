// 作品の詳細は _data/content.yml から書き出されたものを読む。一覧のボタンの data-work と id を対応させる
const readData = (id) => JSON.parse(document.getElementById(id).textContent);
const WORKS = Object.fromEntries(readData("works-data").map((work) => [work.id, work]));
const KIND_LABELS = Object.fromEntries(readData("kinds-data").map((kind) => [kind.id, kind.label]));

// スクロールしたらヘッダーに背景をつける
const header = document.querySelector(".top");
const updateHeader = () => header.classList.toggle("scrolled", window.scrollY > 10);
window.addEventListener("scroll", updateHeader, { passive: true });
updateHeader();

// 作品の種類で絞り込む。JavaScript が使えないときはタブを出さず、すべての作品を並べたままにする
// 絞り込むのは Contents の作品だけで、Inspired（二次創作）はそのまま並べる
const filters = document.querySelector(".filters");
const workItems = document.querySelectorAll("#contents .works > li");
filters.hidden = false;
filters.addEventListener("click", (e) => {
  const button = e.target.closest("button[data-kind]");
  if (!button) return;
  for (const b of filters.querySelectorAll("button")) {
    b.setAttribute("aria-pressed", String(b === button));
  }
  const kind = button.dataset.kind;
  for (const item of workItems) {
    item.hidden = kind !== "" && item.dataset.kind !== kind;
  }
});

// 作品の詳細。データに文章を入れても崩れないよう textContent で入れる
const dialog = document.getElementById("detail");
const $ = (selector) => dialog.querySelector(selector);

const renderCredits = (box, credits) => {
  box.replaceChildren();
  box.hidden = !credits?.length;
  for (const credit of credits ?? []) {
    box.append(
      Object.assign(document.createElement("dt"), { textContent: credit.role }),
      Object.assign(document.createElement("dd"), { textContent: credit.name }),
    );
  }
};

// 公開先へのリンク。まだ公開前でリンクがなければ「近日公開」などの補足を出す
const renderLinks = (box, work) => {
  box.replaceChildren();
  if (work.links?.length) {
    for (const link of work.links) {
      const a = Object.assign(document.createElement("a"), {
        href: link.url,
        textContent: `${link.label} →`,
        target: "_blank",
        rel: "noopener",
      });
      box.append(a);
    }
  } else {
    box.append(Object.assign(document.createElement("p"), { textContent: work.status ?? "準備中" }));
  }
};

// 動画の URL から、埋め込み用の URL を作る。埋め込めないリンクなら null
// - YouTube（youtu.be / watch?v= / shorts / embed の形）は、Cookie を残しにくい youtube-nocookie.com を使う
// - niconico（nicovideo.jp/watch/sm〇〇 や nico.ms/sm〇〇 の形）は、公式の埋め込みプレーヤーを使う
const embedUrl = (url) => {
  const youtube = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/))([\w-]{11})/)?.[1];
  if (youtube) return `https://www.youtube-nocookie.com/embed/${youtube}`;
  const niconico = url.match(/(?:nicovideo\.jp\/watch\/|nico\.ms\/)((?:sm|so|nm)\d+)/)?.[1];
  if (niconico) return `https://embed.nicovideo.jp/watch/${niconico}`;
  return null;
};

// リンクに埋め込める動画があれば、画像の代わりにその場で再生できる枠を出す（リンクの並びで最初のもの）
const renderPlayer = (box, work) => {
  box.replaceChildren();
  const src = (work.links ?? []).map((link) => embedUrl(link.url)).find(Boolean);
  box.hidden = !src;
  if (!src) return false;
  box.append(
    Object.assign(document.createElement("iframe"), {
      src,
      title: work.title,
      allow: "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share",
      allowFullscreen: true,
      referrerPolicy: "strict-origin-when-cross-origin",
    }),
  );
  return true;
};

const openWork = (id) => {
  const work = WORKS[id];
  if (!work) throw new Error(`作品の定義がありません: ${id}`);

  const hasPlayer = renderPlayer($(".detail-player"), work);
  const image = $(".detail-image");
  image.hidden = hasPlayer || !work.image;
  if (!image.hidden) {
    image.src = work.image;
    image.alt = work.image_alt ?? "";
  }
  $(".detail-kind").textContent = KIND_LABELS[work.kind] ?? work.kind;
  $(".detail-title").textContent = work.title;
  $(".detail-text").textContent = work.text;
  renderCredits($(".detail-credits"), work.credits);
  renderLinks($(".detail-links"), work);
  dialog.showModal();
};

// 作品の一覧と、お知らせの「作品を見る」のどちらからでも開く
document.querySelectorAll("[data-work]").forEach((button) => {
  button.addEventListener("click", () => openWork(button.dataset.work));
});

// 枠の外をクリックしたら閉じる（Esc キーでも閉じる）
dialog.addEventListener("click", (e) => {
  if (e.target === dialog) dialog.close();
});

// 閉じたら動画を外して、再生を止める
dialog.addEventListener("close", () => $(".detail-player").replaceChildren());

// お問い合わせフォームは、ページを移動せずに送信して結果を表示する。フォームが準備中のときは何もしない
const form = document.querySelector(".contact-form");
if (form) {
  const formStatus = form.querySelector(".form-status");
  const submitButton = form.querySelector("button[type=submit]");
  const showStatus = (text, isError) => {
    formStatus.textContent = text;
    formStatus.classList.toggle("error", isError);
  };
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    submitButton.disabled = true;
    showStatus("送信しています…", false);
    try {
      const res = await fetch(form.action, {
        method: "POST",
        body: new FormData(form),
        headers: { Accept: "application/json" },
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        const detail = data?.errors?.map((err) => err.message).join(" / ");
        throw new Error(detail || `HTTP ${res.status}`);
      }
      form.reset();
      showStatus("送信しました。内容を確認して、メールでご返信します。", false);
    } catch (err) {
      console.error("お問い合わせの送信に失敗しました", err);
      showStatus(`送信できませんでした（${err.message}）。時間をおいて、もう一度お試しください。`, true);
    } finally {
      submitButton.disabled = false;
    }
  });
}
