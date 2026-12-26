// ===== Cấu hình và trạng thái =====
const DATA_URL = "data/words.json";
const API_URL = "https://api.dictionaryapi.dev/api/v2/entries/en/";
const STORAGE_KEY = "vocabbox.words";
const POS_LABELS = { noun: "Danh từ", verb: "Động từ", adjective: "Tính từ" };

let words = [];       // nguồn dữ liệu duy nhất
let apiItems = [];    // kết quả từ Public API
let toastTimer;
let deletedStack = []; // các từ vừa xóa (mất khi tải lại trang)
const filters = { keyword: "", pos: "all", difficulty: "all", favOnly: false, sort: "new" };

const $ = (selector) => document.querySelector(selector);
const grid = $("#grid");
const form = $("#word-form");

// ===== Hàm tiện ích =====
function escapeHTML(text) {
  return String(text).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

function formatTime(minutes) {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} phút`;
  else if (rest === 0) return `${hours} giờ`;
  return `${hours} giờ ${rest} phút`;
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (toast.hidden = true), 2000);
}

function showState(message, canRetry = false) {
  const box = $("#state");
  box.hidden = !message;
  box.innerHTML = escapeHTML(message) + (canRetry ? ' <button data-retry>Thử lại</button>' : "");
}

// ===== Tải và lưu dữ liệu =====
function saveWords() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(words));
  } catch (error) {
    showToast("Không lưu được vào trình duyệt");
  }
}

function readSaved() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY));
  } catch (error) {
    return null;
  }
}

async function loadWords() {
  const saved = readSaved();
  if (Array.isArray(saved)) {
    words = saved;
    refresh();
    return;
  }
  showState("Đang tải dữ liệu…");
  try {
    const res = await fetch(DATA_URL);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    words = await res.json();
    saveWords();
    refresh();
  } catch (error) {
    showState(`Không tải được dữ liệu (${error.message}).`, true);
  }
}

// ===== Lọc, sắp xếp, hiển thị =====
function getVisibleWords() {
  const keyword = filters.keyword.trim().toLowerCase();
  const result = words.filter((item) =>
    `${item.word} ${item.meanings.join(" ")}`.toLowerCase().includes(keyword) &&
    (filters.pos === "all" || item.category === filters.pos) &&
    (filters.difficulty === "all" || item.difficulty === filters.difficulty) &&
    (!filters.favOnly || item.favorite));

  return result.sort((a, b) => {
    switch (filters.sort) {
      case "name": return a.word.localeCompare(b.word, "en");
      case "time": return a.time - b.time;
      default: return b.id - a.id;
    }
  });
}

function createCard(item) {
  return `
    <article class="card" data-id="${Number(item.id)}">
      <h3>${escapeHTML(item.word)}</h3>
      <p class="tag">${escapeHTML(item.category)} · ${escapeHTML(item.topic)} · ${escapeHTML(item.difficulty)}</p>
      <p>⏱ ${formatTime(item.time)} · ${item.meanings.length} nghĩa</p>
      <div class="actions">
        <button data-action="fav" aria-label="Yêu thích" aria-pressed="${item.favorite}">${item.favorite ? "♥" : "♡"}</button>
        <button data-action="view">Xem</button>
        <button data-action="edit">Sửa</button>
        <button data-action="delete">Xóa</button>
      </div>
    </article>`;
}

function renderStats() {
  const total = words.length;
  const sum = words.reduce((acc, item) => acc + item.time, 0);
  $("#stat-total").textContent = total;
  $("#stat-fav").textContent = words.filter((item) => item.favorite).length;
  $("#stat-quick").textContent = words.filter((item) => item.time <= 30).length;
  $("#stat-avg").textContent = formatTime(total ? Math.round(sum / total) : 0);
}

function refresh() {
  const visible = getVisibleWords();
  grid.innerHTML = visible.map(createCard).join("");
  showState(visible.length ? "" : "Không có từ nào phù hợp.");
  renderStats();
}

// ===== Chi tiết và form =====
function openDetail(item) {
  $("#detail-body").innerHTML = `
    <h2>${escapeHTML(item.word)}</h2>
    <p>${escapeHTML(item.category)} · ${escapeHTML(item.topic)} · ${escapeHTML(item.difficulty)}</p>
    <p>Ôn ${formatTime(item.time)} · Ghi nhớ ${Number(item.level)}/10</p>
    <ul>${item.meanings.map((m) => `<li>${escapeHTML(m)}</li>`).join("")}</ul>`;
  $("#detail").showModal();
}

function clearError(name) {
  form.querySelector(`[data-error="${name}"]`)?.replaceChildren();
  form.elements[name]?.classList.remove("invalid");
}

function openForm(item) {
  form.reset();
  form.elements.id.value = "";
  ["word", "category", "topic", "time", "meanings"].forEach(clearError);
  if (item) {
    ["id", "word", "category", "topic", "time", "difficulty", "level"]
      .forEach((key) => (form.elements[key].value = item[key]));
    form.elements.meanings.value = item.meanings.join("\n");
  }
  $("#form-title").textContent = item ? "Sửa từ" : "Thêm từ";
  $("#level-out").textContent = form.elements.level.value;
  $("#editor").showModal();
}

function validate(data) {
  const errors = {};
  if (data.word.length < 2) errors.word = "Từ cần ít nhất 2 ký tự.";
  if (!data.category) errors.category = "Hãy chọn từ loại.";
  if (!data.topic) errors.topic = "Hãy chọn chủ đề.";
  if (!Number.isInteger(data.time) || data.time < 1 || data.time > 1440) errors.time = "Nhập số nguyên từ 1 đến 1440.";
  if (data.meanings.length === 0) errors.meanings = "Nhập ít nhất 1 nghĩa.";
  return errors;
}

function handleSubmit(event) {
  event.preventDefault();
  const raw = Object.fromEntries(new FormData(form));
  const id = Number(raw.id);
  const data = {
    ...raw,
    word: raw.word.trim(),
    time: Number(raw.time),
    level: Number(raw.level),
    meanings: raw.meanings.split("\n").map((line) => line.trim()).filter(Boolean),
  };
  const errors = validate(data);
  ["word", "category", "topic", "time", "meanings"].forEach(clearError);
  Object.entries(errors).forEach(([name, message]) => {
    form.querySelector(`[data-error="${name}"]`).textContent = message;
    form.elements[name].classList.add("invalid");
  });
  if (Object.keys(errors).length > 0) return;

  const current = words.find((item) => item.id === id);
  if (current) Object.assign(current, data, { id });
  else words = [...words, { ...data, id: Date.now(), favorite: false }];
  saveWords();
  refresh();
  $("#editor").close();
  showToast(current ? "Đã cập nhật" : "Đã thêm từ mới");
}

// ===== Public API: Free Dictionary =====
async function searchApi(event) {
  event.preventDefault();
  const term = $("#api-input").value.trim();
  const box = $("#api-results");
  if (!term) return;
  box.textContent = "Đang tìm…";
  try {
    const res = await fetch(API_URL + encodeURIComponent(term));
    if (res.status === 404) {
      box.textContent = "Không tìm thấy từ này.";
      return;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const entries = await res.json();
    apiItems = entries
      .flatMap((entry) => entry.meanings.map((meaning) => ({
        word: entry.word,
        category: POS_LABELS[meaning.partOfSpeech] || "Khác",
        meanings: meaning.definitions.slice(0, 3).map((d) => d.definition),
      })))
      .slice(0, 8);
    box.innerHTML = apiItems.map((item, index) => `
      <article class="card">
        <h3>${escapeHTML(item.word)}</h3>
        <p class="tag">${item.category}</p>
        <p>${escapeHTML(item.meanings[0] || "")}</p>
        <button data-index="${index}">+ Thêm</button>
      </article>`).join("");
  } catch (error) {
    box.textContent = "Lỗi kết nối, hãy kiểm tra mạng rồi thử lại.";
  }
}

function addFromApi(event) {
  const button = event.target.closest("[data-index]");
  if (!button) return;
  const item = apiItems[Number(button.dataset.index)];
  words = [...words, { ...item, id: Date.now(), topic: "Khác", time: 10, difficulty: "Vừa", level: 1, favorite: false }];
  button.disabled = true;
  saveWords();
  refresh();
  showToast("Đã thêm vào bộ thẻ");
}

// ===== Sự kiện =====
$("#search").addEventListener("input", (e) => { filters.keyword = e.target.value; refresh(); });
$("#difficulty").addEventListener("change", (e) => { filters.difficulty = e.target.value; refresh(); });
$("#sort").addEventListener("change", (e) => { filters.sort = e.target.value; refresh(); });
$("#fav-only").addEventListener("change", (e) => { filters.favOnly = e.target.checked; refresh(); });

// Event delegation 1: nhóm nút từ loại
$("#chips").addEventListener("click", (event) => {
  const chip = event.target.closest("[data-pos]");
  if (!chip) return;
  document.querySelectorAll(".chip").forEach((c) => c.classList.toggle("active", c === chip));
  filters.pos = chip.dataset.pos;
  refresh();
});

// Event delegation 2: mọi nút trên mọi thẻ
grid.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (!button) return;
  const id = Number(button.closest(".card").dataset.id);
  const item = words.find((w) => w.id === id);
  switch (button.dataset.action) {
    case "view": openDetail(item); return;
    case "edit": openForm(item); return;
    case "fav": item.favorite = !item.favorite; break;
    case "delete":
      if (!confirm(`Xóa từ "${item.word}"?`)) return;
      deletedStack = [...deletedStack, item];
      $("#undo-btn").hidden = false;
      words = words.filter((w) => w.id !== id);
      break;
  }
  saveWords();
  refresh();
});

$("#undo-btn").addEventListener("click", () => {
  const item = deletedStack.pop();
  if (!item) return;
  words = [...words, item];
  $("#undo-btn").hidden = deletedStack.length === 0;
  saveWords();
  refresh();
  showToast(`Đã khôi phục "${item.word}"`);
});

$("#add-btn").addEventListener("click", () => openForm());
$("#reset-btn").addEventListener("click", () => {
  if (!confirm("Khôi phục dữ liệu gốc? Các thay đổi sẽ mất.")) return;
  localStorage.removeItem(STORAGE_KEY);
  words = [];
  deletedStack = [];
  $("#undo-btn").hidden = true;
  refresh();
  loadWords();
});
$("#state").addEventListener("click", (e) => { if (e.target.matches("[data-retry]")) loadWords(); });
document.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => b.closest("dialog").close()));
form.addEventListener("submit", handleSubmit);
form.addEventListener("input", (e) => {
  clearError(e.target.name);
  if (e.target.name === "level") $("#level-out").textContent = e.target.value;
});
$("#api-form").addEventListener("submit", searchApi);
$("#api-results").addEventListener("click", addFromApi);
document.addEventListener("keydown", (event) => {
  if (event.key === "/" && !event.target.matches("input, textarea") && !document.querySelector("dialog[open]")) {
    event.preventDefault();
    $("#search").focus();
  }
});

// ===== Chế độ sáng / tối =====
const THEME_KEY = "vocabbox.theme";
const themeBtn = $("#theme-btn");

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  themeBtn.textContent = theme === "dark" ? "☀️ Sáng" : "🌙 Tối";
}

themeBtn.addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  applyTheme(next);
  localStorage.setItem(THEME_KEY, next);
});

applyTheme(localStorage.getItem(THEME_KEY) || "light");

loadWords();
