const SCHOOL = { officeCode: "C10", schoolCode: "7150107", name: "부산중앙고등학교" };

const API_URL = "https://open.neis.go.kr/hub/mealServiceDietInfo";
const REFRESH_INTERVAL = 5 * 60 * 1000;
const ALLERGENS = {
  1: "난류", 2: "우유", 3: "메밀", 4: "땅콩", 5: "대두", 6: "밀",
  7: "고등어", 8: "게", 9: "새우", 10: "돼지고기", 11: "복숭아",
  12: "토마토", 13: "아황산류", 14: "호두", 15: "닭고기", 16: "쇠고기",
  17: "오징어", 18: "조개류", 19: "잣",
};
const dateElement = document.querySelector("#today-date");
const statusElement = document.querySelector("#status");
const mealsElement = document.querySelector("#meals");
const refreshButton = document.querySelector("#refresh-button");
const settingsForm = document.querySelector("#settings-form");
const apiKeyInput = document.querySelector("#api-key");
const settingsStatus = document.querySelector("#settings-status");
const API_KEY_STORAGE = "jungang-neis-api-key";
const ALLERGY_STORAGE = "jungang-meal-allergies";
const dateInput = document.querySelector("#meal-date");
const weekDays = document.querySelector("#week-days");
const allergyChoices = document.querySelector("#allergy-choices");
const allergyStatus = document.querySelector("#allergy-status");
let knownToday = getKoreanDate();
let selectedDate = knownToday;
let latestRequest = 0;
let activeController;
let currentRows = [];
let currentMessage;
let currentIsSample = false;
let selectedAllergens = readAllergies();

document.querySelector("#school-name").textContent = SCHOOL.name;
document.title = `${SCHOOL.name} | 오늘의 급식`;

function readApiKey() {
  try {
    return (localStorage.getItem(API_KEY_STORAGE) || "").trim();
  } catch {
    settingsStatus.textContent = "브라우저 저장소를 사용할 수 없습니다. 키 없이 조회합니다.";
    return "";
  }
}

function updateSettingsStatus() {
  const key = readApiKey();
  if (key) settingsStatus.textContent = "이 브라우저에 인증키가 저장되어 있습니다.";
  else if (!settingsStatus.textContent.includes("저장소")) {
    settingsStatus.textContent = "저장된 인증키가 없습니다. 키 없이 조회합니다.";
  }
}

function reloadWithSettings() {
  loadMeals();
}

function saveApiKey(value) {
  try {
    const key = value.trim();
    if (key) localStorage.setItem(API_KEY_STORAGE, key);
    else localStorage.removeItem(API_KEY_STORAGE);
    apiKeyInput.value = "";
    settingsStatus.textContent = key
      ? "인증키를 이 브라우저에 저장했습니다. 다시 조회합니다."
      : "인증키를 삭제했습니다. 키 없이 다시 조회합니다.";
    reloadWithSettings();
  } catch {
    apiKeyInput.value = "";
    settingsStatus.textContent = "브라우저 저장소에 접근할 수 없어 변경하지 못했습니다. 저장소 설정을 확인해 주세요.";
  }
}

settingsForm.addEventListener("submit", (event) => {
  event.preventDefault();
  saveApiKey(apiKeyInput.value);
});
document.querySelector("#delete-api-key").addEventListener("click", () => saveApiKey(""));
document.querySelector("#settings").addEventListener("toggle", (event) => {
  if (!event.target.open) apiKeyInput.value = "";
});
window.addEventListener("storage", (event) => {
  if (event.key === API_KEY_STORAGE || event.key === null) {
    apiKeyInput.value = "";
    settingsStatus.textContent = "";
    updateSettingsStatus();
    reloadWithSettings();
  }
});
updateSettingsStatus();

function readAllergies() {
  try {
    const saved = JSON.parse(localStorage.getItem(ALLERGY_STORAGE) || "[]");
    return new Set(Array.isArray(saved) ? saved.filter((n) => Number.isInteger(n) && ALLERGENS[n]) : []);
  } catch {
    return new Set();
  }
}

function renderAllergyChoices() {
  allergyChoices.replaceChildren();
  for (const [code, label] of Object.entries(ALLERGENS)) {
    const wrapper = document.createElement("label");
    wrapper.className = "allergy-choice";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.id = `allergy-${code}`;
    input.name = "allergies";
    input.value = code;
    input.checked = selectedAllergens.has(Number(code));
    const text = document.createElement("span");
    text.textContent = `${code} ${label}`;
    wrapper.append(input, text);
    allergyChoices.append(wrapper);
  }
}

allergyChoices.addEventListener("change", (event) => {
  if (event.target.type !== "checkbox") return;
  const code = Number(event.target.value);
  if (!ALLERGENS[code]) return;
  if (event.target.checked) selectedAllergens.add(code);
  else selectedAllergens.delete(code);
  try {
    localStorage.setItem(ALLERGY_STORAGE, JSON.stringify([...selectedAllergens].sort((a, b) => a - b)));
    allergyStatus.textContent = `${selectedAllergens.size}개 선택 · 이 브라우저에 저장했습니다.`;
  } catch {
    allergyStatus.textContent = "저장소를 사용할 수 없어 이번 화면에만 적용합니다.";
  }
  renderMeals(currentRows, currentMessage, currentIsSample);
});
window.addEventListener("storage", (event) => {
  if (event.key === ALLERGY_STORAGE || event.key === null) {
    selectedAllergens = readAllergies();
    renderAllergyChoices();
    allergyStatus.textContent = `${selectedAllergens.size}개 선택`;
    renderMeals(currentRows, currentMessage, currentIsSample);
  }
});
renderAllergyChoices();
allergyStatus.textContent = `${selectedAllergens.size}개 선택`;

function toIsoDate(date) {
  return `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`;
}

function shiftDate(date, days) {
  const value = new Date(`${toIsoDate(date)}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10).replaceAll("-", "");
}

function selectDate(date) {
  if (!/^\d{8}$/.test(date) || date < "19000101" || date > "21001231") return;
  const value = new Date(`${toIsoDate(date)}T12:00:00Z`);
  if (Number.isNaN(value.getTime()) || value.toISOString().slice(0, 10) !== toIsoDate(date)) return;
  selectedDate = date;
  loadMeals();
}

document.querySelector("#previous-day").addEventListener("click", () => selectDate(shiftDate(selectedDate, -1)));
document.querySelector("#next-day").addEventListener("click", () => selectDate(shiftDate(selectedDate, 1)));
document.querySelector("#go-today").addEventListener("click", () => selectDate(getKoreanDate()));
dateInput.addEventListener("change", () => {
  selectDate(dateInput.value.replaceAll("-", ""));
  dateInput.value = toIsoDate(selectedDate);
});
document.addEventListener("keydown", (event) => {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.isComposing) return;
  if (event.target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return;
  if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
  event.preventDefault();
  selectDate(shiftDate(selectedDate, event.key === "ArrowLeft" ? -1 : 1));
});

function renderWeek(date) {
  const day = new Date(`${toIsoDate(date)}T12:00:00Z`).getUTCDay();
  const monday = shiftDate(date, -((day + 6) % 7));
  const labels = ["월", "화", "수", "목", "금", "토", "일"];
  // 버튼을 재사용해 키보드로 이동할 때도 초점을 유지합니다.
  labels.forEach((label, index) => {
    let button = weekDays.children[index];
    if (!button) {
      button = document.createElement("button");
      button.type = "button";
      button.addEventListener("click", () => selectDate(button.dataset.date));
      weekDays.append(button);
    }
    const target = shiftDate(monday, index);
    button.dataset.date = target;
    button.className = `week-day${index >= 5 ? " is-weekend" : ""}${target === date ? " is-selected" : ""}`;
    button.textContent = `${label} ${Number(target.slice(6))}`;
    button.setAttribute("aria-label", `${toIsoDate(target)} ${label}요일`);
    button.setAttribute("aria-pressed", String(target === date));
  });
}

// 기기의 시간대와 관계없이 한국의 오늘 날짜로 조회합니다.
function getKoreanDate() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}${values.month}${values.day}`;
}

function showDate(date) {
  const isoDate = `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`;
  dateElement.dateTime = isoDate;
  dateElement.textContent = new Intl.DateTimeFormat("ko-KR", {
    timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric", weekday: "long",
  }).format(new Date(`${isoDate}T12:00:00+09:00`));
  dateInput.value = isoDate;
  renderWeek(date);
  document.querySelector("#previous-day").disabled = date === "19000101";
  document.querySelector("#next-day").disabled = date === "21001231";
  document.querySelector("#table-kicker").textContent = date === getKoreanDate() ? "TODAY’S TABLE" : "DAILY TABLE";
}

// 메뉴 끝의 (1.5.6), 1.5.6. 등을 분리합니다. 메뉴 안의 일반 숫자는 유지합니다.
function parseDish(dish) {
  let name = dish.trim();
  const allergens = new Set();
  while (name) {
    const suffix = name.match(/\(\s*(\d+(?:\s*[.,]\s*\d+)*[.,]?)\s*\)\s*$|(\d+(?:\s*\.\s*\d+)+\.?|\d+\.)\s*$/);
    if (!suffix) break;
    const codes = (suffix[1] || suffix[2]).match(/\d+/g).map(Number);
    // 알 수 없는 번호는 원문에 남겨 정보가 유실되지 않게 합니다.
    if (codes.some((code) => !ALLERGENS[code])) break;
    codes.forEach((code) => allergens.add(code));
    name = name.slice(0, suffix.index).trim();
  }
  return { name, allergens: [...allergens].sort((a, b) => a - b) };
}

function renderMeals(rows, message = "등록된 급식이 없습니다.", isSample = false) {
  currentRows = rows;
  currentMessage = message;
  currentIsSample = isSample;
  document.querySelector("#api-source").hidden = isSample;
  document.querySelector("#sample-source").hidden = !isSample;
  for (const code of ["1", "2", "3"]) {
    const menuElement = document.querySelector(`#menu-${code}`);
    const caloriesElement = document.querySelector(`#calories-${code}`);
    const nutritionElement = document.querySelector(`#nutrition-${code}`);
    const nutritionList = document.querySelector(`#nutrition-list-${code}`);
    const wasOpen = nutritionElement.open;
    nutritionList.replaceChildren();
    const nutrients = splitMealLines(rows.find((row) => String(row.MMEAL_SC_CODE) === code)?.NTR_INFO);
    nutritionElement.hidden = !rows.some((row) => String(row.MMEAL_SC_CODE) === code);
    nutritionElement.open = wasOpen;
    for (const nutrient of nutrients) {
      const line = document.createElement("li");
      line.textContent = nutrient;
      nutritionList.append(line);
    }
    if (!nutrients.length) {
      const line = document.createElement("li");
      line.textContent = "영양 정보가 없습니다.";
      nutritionList.append(line);
    }
    const meal = rows.find((row) => String(row.MMEAL_SC_CODE) === code);
    menuElement.replaceChildren();

    if (isSample) {
      const badge = document.createElement("span");
      badge.className = "badge";
      badge.textContent = "예시 데이터";
      menuElement.append(badge);
    }

    if (!meal) {
      const empty = document.createElement("p");
      empty.className = "empty";
      empty.textContent = message;
      menuElement.append(empty);
      caloriesElement.textContent = "칼로리 정보 없음";
      continue;
    }

    const dishes = splitMealLines(meal.DDISH_NM);
    const list = document.createElement("ul");
    for (const dish of dishes) {
      const item = document.createElement("li");
      const parsed = parseDish(dish);
      const matches = parsed.allergens.filter((code) => selectedAllergens.has(code));
      if (matches.length) {
        item.className = "is-allergen";
        const warning = document.createElement("span");
        warning.className = "allergy-warning";
        warning.textContent = "⚠ 내 알레르기 포함 ";
        item.append(warning);
      }
      const name = document.createElement("span");
      name.className = "dish-name";
      // API의 메뉴는 HTML로 삽입하지 않고 텍스트로 표시합니다.
      name.textContent = parsed.name;
      item.append(name);
      if (parsed.allergens.length) {
        const tags = document.createElement("span");
        tags.className = "allergen-tags";
        tags.setAttribute("role", "group");
        tags.setAttribute("aria-label", "알레르기 유발 식재료");
        for (const code of parsed.allergens) {
          const tag = document.createElement("span");
          tag.className = `allergen-tag${selectedAllergens.has(code) ? " is-matched" : ""}`;
          tag.textContent = `${code} ${ALLERGENS[code]}`;
          tags.append(tag);
        }
        item.append(tags);
      }
      list.append(item);
    }
    if (dishes.length) {
      menuElement.append(list);
    } else {
      const empty = document.createElement("p");
      empty.className = "empty";
      empty.textContent = "메뉴 정보가 없습니다.";
      menuElement.append(empty);
    }
    caloriesElement.textContent = meal.CAL_INFO ? `열량 · ${meal.CAL_INFO}` : "칼로리 정보 없음";
  }
}

function splitMealLines(value) {
  return String(value || "").split(/<br\s*\/?\s*>|&lt;br\s*\/?\s*&gt;|\r?\n/gi)
    .map((line) => line.trim()).filter(Boolean);
}

async function loadMeals() {
  const requestId = ++latestRequest;
  activeController?.abort();
  refreshButton.disabled = true;
  mealsElement.setAttribute("aria-busy", "true");
  statusElement.classList.remove("is-error");
  statusElement.textContent = "선택한 날짜의 급식을 불러오는 중입니다.";
  const today = getKoreanDate();
  if (selectedDate === knownToday) selectedDate = today;
  knownToday = today;
  const date = selectedDate;
  showDate(date);
  renderMeals([], "불러오는 중…");
  for (const code of ["1", "2", "3"]) document.querySelector(`#nutrition-${code}`).open = false;
  // 저장된 키가 없으면 기존과 같이 인증키 없이 조회합니다.
  const params = new URLSearchParams({
    Type: "json", pIndex: "1", pSize: "5",
    ATPT_OFCDC_SC_CODE: SCHOOL.officeCode,
    SD_SCHUL_CODE: SCHOOL.schoolCode,
    MLSV_YMD: date,
  });
  const apiKey = readApiKey();
  if (apiKey) params.set("KEY", apiKey);
  const controller = new AbortController();
  activeController = controller;
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(`${API_URL}?${params}`, {
      signal: controller.signal, cache: "no-store",
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (requestId !== latestRequest) return;
    const blocks = data.mealServiceDietInfo;
    const result = data.RESULT || blocks?.find((block) => block.head)?.head
      ?.find((entry) => entry.RESULT)?.RESULT;
    if (result?.CODE === "INFO-200") {
      const message = date === getKoreanDate() ? "오늘은 급식이 없어요" : "이날은 급식이 없어요";
      renderMeals([], message);
      statusElement.textContent = message;
      return;
    }
    if (result && result.CODE !== "INFO-000") throw new Error(result.CODE);
    const rows = blocks?.find((block) => Array.isArray(block.row))?.row;
    if (!Array.isArray(rows)) throw new Error("급식 응답 형식을 확인할 수 없습니다.");
    const todayMeals = rows.filter((row) => row.MLSV_YMD === date);
    if (!todayMeals.length) {
      const message = date === getKoreanDate() ? "오늘은 급식이 없어요" : "이날은 급식이 없어요";
      renderMeals([], message);
      statusElement.textContent = message;
      return;
    }
    renderMeals(todayMeals);
    const updatedAt = new Intl.DateTimeFormat("ko-KR", {
      timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit",
    }).format(new Date());
    statusElement.textContent = `${updatedAt} 조회 완료 · 5분마다 자동으로 갱신합니다.`;
  } catch {
    if (requestId !== latestRequest) return;
    // 통신 오류 객체에는 요청 URL과 키가 포함될 수 있으므로 로그에 남기지 않습니다.
    renderMeals(SAMPLE_MEALS, undefined, true);
    statusElement.classList.add("is-error");
    statusElement.textContent = "예시 데이터 · 급식 정보를 불러오지 못해 가상의 하루 식단을 표시합니다. 선택한 날짜의 실제 급식이 아닙니다. 연결 후 새로고침해 주세요.";
  } finally {
    clearTimeout(timeout);
    if (requestId === latestRequest) {
      refreshButton.disabled = false;
      mealsElement.setAttribute("aria-busy", "false");
      // 오늘을 보고 있다가 자정이 지나면 새 오늘로 갱신합니다.
      if (date === knownToday && knownToday !== getKoreanDate()) loadMeals();
    }
  }
}

refreshButton.addEventListener("click", loadMeals);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) loadMeals();
});
setInterval(() => { if (!document.hidden) loadMeals(); }, REFRESH_INTERVAL);
loadMeals();
