// 作品の詳細は _data/content.yml から書き出されたものを読む。一覧のボタンの data-work と id を対応させる
const readData = (id) => JSON.parse(document.getElementById(id).textContent);
const WORKS = Object.fromEntries(readData("works-data").map((work) => [work.id, work]));
const KINDS = Object.fromEntries(readData("kinds-data").map((kind) => [kind.id, kind]));
// 作品の種類の名前。小区分（genre）があればその名前、なければ大区分の名前を出す
const kindLabel = (work) => {
  const kind = KINDS[work.kind];
  const label = kind?.genres?.find((genre) => genre.id === work.genre) ?? kind;
  return (isEnglish() ? (label?.label_en ?? label?.label) : label?.label) ?? work.kind;
};
// 担当・作品の状態などの英語（content.yml の en.terms）。ここにない言葉は日本語のまま出す
const TERMS = readData("terms-data") ?? {};
// メンバーの名前のローマ字。英語版のクレジットでは、単語ごとに頭文字だけ大文字にして出す（KATO SEICHI → Kato Seichi）
const titleCase = (text) => text.toLowerCase().replace(/(^|\s)(\S)/g, (_, sep, ch) => sep + ch.toUpperCase());
const MEMBERS = readData("members-data");
const MEMBER_NAMES_EN = Object.fromEntries(
  MEMBERS.filter((member) => member.name_en).map((member) => [member.name, titleCase(member.name_en)]),
);

// 日本語版・英語版の切り替え。どちらの文章もページに入れておき、<html data-lang> で片方だけを見せる
const root = document.documentElement;
const isEnglish = () => root.dataset.lang === "en";
const term = (word) => (isEnglish() ? (TERMS[word] ?? word) : word);
const langSwitch = document.querySelector(".lang-switch");
const placeholders = document.querySelectorAll("[data-placeholder-en]");
for (const input of placeholders) input.dataset.placeholderJa = input.placeholder;

const setLang = (lang) => {
  root.dataset.lang = lang;
  root.lang = lang;
  for (const button of langSwitch.querySelectorAll("button")) {
    button.setAttribute("aria-pressed", String(button.dataset.lang === lang));
  }
  for (const input of placeholders) {
    input.placeholder = lang === "en" ? input.dataset.placeholderEn : input.dataset.placeholderJa;
  }
  // 作品の詳細やメンバーの紹介を開いたまま切り替えたら、中身を描き直す
  if (dialog.open) renderView();
};

langSwitch.hidden = false;
langSwitch.addEventListener("click", (e) => {
  const button = e.target.closest("button[data-lang]");
  if (!button) return;
  setLang(button.dataset.lang);
  try {
    localStorage.setItem("lang", button.dataset.lang);
  } catch (err) {
    // 保存を禁止しているブラウザでは、次に開いたときは日本語に戻る
    console.warn("選んだ言語を保存できませんでした", err);
  }
});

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
      Object.assign(document.createElement("dt"), { textContent: term(credit.role) }),
      Object.assign(document.createElement("dd"), {
        textContent: isEnglish() ? (MEMBER_NAMES_EN[credit.name] ?? term(credit.name)) : credit.name,
      }),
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
        textContent: `${term(link.label)} →`,
        target: "_blank",
        rel: "noopener",
      });
      box.append(a);
    }
  } else {
    const pending = isEnglish() ? "Coming Soon" : "準備中";
    box.append(Object.assign(document.createElement("p"), { textContent: work.status ? term(work.status) : pending }));
  }
};

// 連載・まとめ（entries）の各回。日付・タイトルを並べ、リンクがあれば行ごとリンクにする。並びはデータに書いた順
const formatDate = (date) => String(date ?? "").slice(0, 10).replaceAll("-", ".");

const renderEntries = (box, entries) => {
  box.replaceChildren();
  box.hidden = !entries?.length;
  for (const entry of entries ?? []) {
    const row = entry.url
      ? Object.assign(document.createElement("a"), { href: entry.url, target: "_blank", rel: "noopener" })
      : document.createElement("span");
    row.className = "entry";
    const date = Object.assign(document.createElement("time"), { textContent: formatDate(entry.date) });
    if (entry.date) date.dateTime = String(entry.date).slice(0, 10);
    row.append(date, Object.assign(document.createElement("span"), { className: "entry-title", textContent: entry.title }));
    const li = document.createElement("li");
    li.append(row);
    box.append(li);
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

// ポップアップに出しているもの。{ work: 作品の id, from: 戻り先のメンバーの番号 } か { member: メンバーの番号 }
let view = null;

const renderWork = (id, fromMember) => {
  const work = WORKS[id];
  if (!work) throw new Error(`作品の定義がありません: ${id}`);

  const hasPlayer = renderPlayer($(".detail-player"), work);
  const image = $(".detail-image");
  image.hidden = hasPlayer || !work.image;
  if (!image.hidden) {
    image.src = work.image;
    image.alt = work.image_alt ?? "";
  }
  $(".detail-kind").textContent = kindLabel(work);
  $(".detail-title").textContent = work.title;
  // 英語版では、紹介文・あらすじ（日本語だけ）は出さない
  $(".detail-text").textContent = work.text;
  $(".detail-text").hidden = isEnglish();
  renderCredits($(".detail-credits"), work.credits);
  renderEntries($(".detail-entries"), work.entries);
  renderLinks($(".detail-links"), work);
  // メンバーの紹介から開いたときは、そのメンバーに戻るボタンを出す
  const back = $(".detail-back");
  back.hidden = fromMember == null;
  if (!back.hidden) {
    const member = MEMBERS[fromMember];
    back.textContent = `← ${isEnglish() ? (MEMBER_NAMES_EN[member.name] ?? member.name) : member.name}`;
  }
};

// メンバーの紹介。アイコン・担当・名前・ひとことは、メンバー一覧のカードから写す（ないものは出さない）
const workButtons = (group) => [...document.querySelectorAll(`#${group} .works [data-work]`)];

const renderMember = (index) => {
  const member = MEMBERS[index];
  if (!member) throw new Error(`メンバーの定義がありません: ${index}`);
  const card = document.querySelector(`.member[data-member="${index}"]`);
  const profile = $(".member-profile");
  profile.replaceChildren();
  const avatar = card.querySelector(".avatar")?.cloneNode(true);
  if (avatar) profile.append(avatar);
  const text = document.createElement("div");
  for (const p of card.querySelectorAll(":scope > p")) text.append(p.cloneNode(true));
  profile.append(text);

  // 関わった作品を、ページの一覧と同じ順に並べる。サムネイルも一覧から写す
  for (const box of dialog.querySelectorAll(".member-works-group")) {
    const list = box.querySelector("ul");
    list.replaceChildren();
    for (const button of workButtons(box.dataset.group)) {
      const work = WORKS[button.dataset.work];
      const roles = (work?.credits ?? []).filter((credit) => credit.name === member.name).map((credit) => term(credit.role));
      if (!roles.length) continue;
      const item = Object.assign(document.createElement("button"), { type: "button", className: "member-work" });
      item.dataset.open = work.id;
      const thumb = button.querySelector(".thumb")?.cloneNode(true);
      if (thumb) item.append(thumb);
      const body = Object.assign(document.createElement("span"), { className: "member-work-body" });
      body.append(
        Object.assign(document.createElement("span"), {
          className: "kind",
          textContent: kindLabel(work),
        }),
        Object.assign(document.createElement("span"), { className: "title", textContent: work.title }),
        Object.assign(document.createElement("span"), { className: "creators", textContent: roles.join(" / ") }),
      );
      item.append(body);
      const li = document.createElement("li");
      li.append(item);
      list.append(li);
    }
    box.hidden = !list.children.length;
  }
  $(".member-works").hidden = [...dialog.querySelectorAll(".member-works-group")].every((box) => box.hidden);
};

// 行の中でのカードの左端の位置（行のスクロール量を含めた、行の左端からの距離）
const cardLeft = (list, item) => item.getBoundingClientRect().left - list.getBoundingClientRect().left + list.scrollLeft;

// 作品の行が入りきらないときだけ、まだ先がある側に「‹」「›」のボタンを出す
const updateRowScroll = () => {
  for (const row of dialog.querySelectorAll(".member-works-row")) {
    const list = row.querySelector("ul");
    const last = list.lastElementChild;
    const contentEnd = last ? cardLeft(list, last) + last.offsetWidth : 0;
    // 入りきらない行だけ、最後のカードも左端までスクロールできるよう末尾に余白をつける（style.css の .is-overflowing）
    row.classList.toggle("is-overflowing", contentEnd > list.clientWidth + 1);
    const prev = row.querySelector(".prev");
    const next = row.querySelector(".next");
    prev.hidden = list.scrollLeft <= 1;
    next.hidden = contentEnd <= list.scrollLeft + list.clientWidth + 1;
    prev.setAttribute("aria-label", isEnglish() ? "Previous" : "前へ");
    next.setAttribute("aria-label", isEnglish() ? "Next" : "次へ");
  }
};

// ボタン1回で、見えている枚数ぶん送り、送った先のカードの左端を行の左端にそろえる
const scrollRow = (list, direction) => {
  const items = [...list.children];
  if (items.length < 2) return;
  const stride = cardLeft(list, items[1]) - cardLeft(list, items[0]);
  const gap = stride - items[0].offsetWidth;
  const perPage = Math.max(1, Math.floor((list.clientWidth + gap) / stride));
  const current = Math.max(0, items.findIndex((item) => cardLeft(list, item) >= list.scrollLeft - 1));
  const target = Math.min(items.length - 1, Math.max(0, current + direction * perPage));
  list.scrollTo({ left: cardLeft(list, items[target]), behavior: "smooth" });
};

for (const row of dialog.querySelectorAll(".member-works-row")) {
  const list = row.querySelector("ul");
  list.addEventListener("scroll", updateRowScroll, { passive: true });
  row.querySelector(".prev").addEventListener("click", () => scrollRow(list, -1));
  row.querySelector(".next").addEventListener("click", () => scrollRow(list, 1));
}
window.addEventListener("resize", () => {
  if (dialog.open) updateRowScroll();
});

// いま開いているものを描き直す。作品とメンバーのどちらを出すかもここで切り替える
const renderView = () => {
  const isMember = view.member != null;
  $(".detail-close").setAttribute("aria-label", isEnglish() ? "Close" : "閉じる");
  $(".detail-work").hidden = isMember;
  $(".detail-member").hidden = !isMember;
  if (isMember) {
    $(".detail-player").replaceChildren();
    renderMember(view.member);
    for (const list of dialog.querySelectorAll(".member-works-row ul")) list.scrollLeft = 0;
    updateRowScroll();
  } else {
    renderWork(view.work, view.from);
  }
};

const show = (next) => {
  view = next;
  renderView();
  if (!dialog.open) dialog.showModal();
  // 幅は表示してからでないと測れないので、開いたあとにボタンの出し入れを決める
  if (view.member != null) updateRowScroll();
  // 中身を入れ替えたら、先頭に読み上げ・キー操作の位置を戻す
  dialog.scrollTop = 0;
  (view.member != null ? $(".detail-member") : $(".detail-title")).focus();
};

// 作品の一覧と、お知らせの「作品を見る」のどちらからでも開く
document.querySelectorAll("[data-work]").forEach((button) => {
  button.addEventListener("click", () => show({ work: button.dataset.work }));
});

document.querySelectorAll(".member-open").forEach((button) => {
  button.addEventListener("click", () => show({ member: Number(button.closest(".member").dataset.member) }));
});

dialog.addEventListener("click", (e) => {
  // 枠の外をクリックしたら閉じる（Esc キーでも閉じる）
  if (e.target === dialog) {
    dialog.close();
    return;
  }
  // メンバーの紹介の作品を押したら、その作品の詳細に切り替える
  const item = e.target.closest(".member-work");
  if (item) {
    show({ work: item.dataset.open, from: view.member });
    return;
  }
  if (e.target.closest(".detail-back")) show({ member: view.from });
  if (e.target.closest(".detail-close")) dialog.close();
});

// 閉じたら動画を外して、再生を止める
dialog.addEventListener("close", () => {
  $(".detail-player").replaceChildren();
  view = null;
});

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
    showStatus(isEnglish() ? "Sending…" : "送信しています…", false);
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
      showStatus(isEnglish() ? "Sent. We will reply to you by email." : "送信しました。内容を確認して、メールでご返信します。", false);
    } catch (err) {
      console.error("お問い合わせの送信に失敗しました", err);
      showStatus(
        isEnglish()
          ? `Could not send (${err.message}). Please try again later.`
          : `送信できませんでした（${err.message}）。時間をおいて、もう一度お試しください。`,
        true,
      );
    } finally {
      submitButton.disabled = false;
    }
  });
}

// 前に英語版を選んでいたら、入力欄の例文なども英語にそろえる
setLang(root.dataset.lang);
