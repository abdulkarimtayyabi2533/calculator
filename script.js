// Scientific Calculator — recursive-descent parser, no eval().
// Supports: + − × ÷ % ^ ! parentheses, sin cos tan (and inverses),
// ln log √, constants π e, physics constants library, scientific
// notation (e.g. 6.626e-34), DEG/RAD mode, and Ans.

const expressionEl = document.getElementById("expression");
const resultEl = document.getElementById("result");
const historyList = document.getElementById("historyList");
const angleBtn = document.getElementById("angleToggle");

let expr = "";
let lastAnswer = 0;
let justEvaluated = false;
let useDegrees = true;

const DISPLAY_MAP = { "×": "*", "÷": "/", "−": "-", "π": "π", "e": "e" };

function render() {
  expressionEl.textContent = expr || "";
  resultEl.classList.remove("error");
}

// Format a result without losing very small/large values (e.g. Planck's
// constant 6.626e-34 must not round down to 0).
function formatResult(value) {
  if (value === 0) return "0";
  const abs = Math.abs(value);
  if (abs >= 1e12 || abs < 1e-9) {
    return value.toExponential(10).replace(/\.?0+e/, "e");
  }
  return String(Math.round(value * 1e12) / 1e12);
}

function showResult(value) {
  resultEl.textContent = formatResult(value);
  resultEl.classList.remove("error");
}

function showError() {
  resultEl.textContent = "Error";
  resultEl.classList.add("error");
}

function factorial(n) {
  if (n < 0 || !Number.isInteger(n) || n > 170) throw new Error("Bad factorial");
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

// ---------- Tokenizer ----------
function tokenize(input) {
  const tokens = [];
  let i = 0;
  while (i < input.length) {
    const ch = input[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (/[0-9.]/.test(ch)) {
      let num = "";
      while (i < input.length && /[0-9.]/.test(input[i])) num += input[i++];
      if ((num.match(/\./g) || []).length > 1) throw new Error("Bad number");
      // Scientific notation, e.g. 6.62607015e-34 (physics constants).
      // Only consumed when digits follow the e, so "2e" still means 2 × e.
      if ((input[i] === "e" && /[0-9]/.test(input[i + 1] || "")) ||
          (input[i] === "e" && /[+-]/.test(input[i + 1] || "") && /[0-9]/.test(input[i + 2] || ""))) {
        num += input[i++];
        if (/[+-]/.test(input[i])) num += input[i++];
        while (i < input.length && /[0-9]/.test(input[i])) num += input[i++];
      }
      tokens.push({ type: "num", value: parseFloat(num) });
      continue;
    }
    if (ch === "π") { tokens.push({ type: "num", value: Math.PI }); i++; continue; }
    if (ch === "e") { tokens.push({ type: "num", value: Math.E }); i++; continue; }
    if ("+-*/%^!()".includes(ch)) { tokens.push({ type: "op", value: ch }); i++; continue; }
    if (/[a-zA-Z⁻¹²√]/.test(ch)) {
      let name = "";
      while (i < input.length && /[a-zA-Z⁻¹²√]/.test(input[i])) name += input[i++];
      tokens.push({ type: "fn", value: name });
      continue;
    }
    throw new Error("Unknown character: " + ch);
  }
  return tokens;
}

// ---------- Parser ----------
function parse(input) {
  const tokens = tokenize(input);
  let pos = 0;

  const peek = () => tokens[pos];
  const next = () => tokens[pos++];

  function parseExpr() {
    let value = parseTerm();
    while (peek() && peek().type === "op" && (peek().value === "+" || peek().value === "-")) {
      const op = next().value;
      const rhs = parseTerm();
      value = op === "+" ? value + rhs : value - rhs;
    }
    return value;
  }

  function parseTerm() {
    let value = parsePower();
    while (peek() && peek().type === "op" && ["*", "/", "%"].includes(peek().value)) {
      const op = next().value;
      const rhs = parsePower();
      if (op === "*") value *= rhs;
      else if (op === "/") {
        if (rhs === 0) throw new Error("Division by zero");
        value /= rhs;
      } else value %= rhs;
    }
    return value;
  }

  function parsePower() {
    let base = parseUnary();
    if (peek() && peek().type === "op" && peek().value === "^") {
      next();
      const exponent = parsePower(); // right-associative
      base = Math.pow(base, exponent);
    }
    return base;
  }

  function parseUnary() {
    if (peek() && peek().type === "op" && (peek().value === "+" || peek().value === "-")) {
      const op = next().value;
      const value = parseUnary();
      return op === "-" ? -value : value;
    }
    return parsePostfix();
  }

  function parsePostfix() {
    let value = parsePrimary();
    while (peek() && peek().type === "op" && peek().value === "!") {
      next();
      value = factorial(value);
    }
    return value;
  }

  const toRad = (x) => (useDegrees ? (x * Math.PI) / 180 : x);
  const fromRad = (x) => (useDegrees ? (x * 180) / Math.PI : x);

  function applyFn(name, arg) {
    switch (name) {
      case "sin": return Math.sin(toRad(arg));
      case "cos": return Math.cos(toRad(arg));
      case "tan": return Math.tan(toRad(arg));
      case "sin⁻¹": case "asin": return fromRad(Math.asin(arg));
      case "cos⁻¹": case "acos": return fromRad(Math.acos(arg));
      case "tan⁻¹": case "atan": return fromRad(Math.atan(arg));
      case "ln": return Math.log(arg);
      case "log": return Math.log10(arg);
      case "√": case "sqrt": return Math.sqrt(arg);
      default: throw new Error("Unknown function: " + name);
    }
  }

  function parsePrimary() {
    const token = next();
    if (!token) throw new Error("Unexpected end");
    if (token.type === "num") return token.value;
    if (token.type === "op" && token.value === "(") {
      const value = parseExpr();
      const closing = next();
      if (!closing || closing.value !== ")") throw new Error("Missing )");
      return value;
    }
    if (token.type === "fn") {
      const arg = parsePrimary();
      if (token.value === "1/") {
        if (arg === 0) throw new Error("Division by zero");
        return 1 / arg;
      }
      return applyFn(token.value, arg);
    }
    throw new Error("Unexpected token");
  }

  const value = parseExpr();
  if (pos < tokens.length) throw new Error("Unexpected input");
  if (typeof value !== "number" || !isFinite(value)) throw new Error("Invalid result");
  return value;
}

// ---------- UI wiring ----------
function insert(text) {
  if (justEvaluated && /[0-9.πe)]/.test(text[0])) {
    expr = "";
  }
  justEvaluated = false;
  expr += text;
  render();
}

function evaluate() {
  if (!expr.trim()) return;
  try {
    const jsExpr = [...expr].map((c) => DISPLAY_MAP[c] || c).join("");
    const value = parse(jsExpr);
    addHistory(expr, value);
    lastAnswer = value;
    expr = formatResult(value);
    showResult(value);
    justEvaluated = true;
  } catch {
    showError();
  }
}

function addHistory(expression, value) {
  const li = document.createElement("li");
  const formatted = formatResult(value);
  li.textContent = `${expression} = ${formatted}`;
  li.addEventListener("click", () => {
    expr = formatted;
    render();
    showResult(value);
    justEvaluated = true;
  });
  historyList.prepend(li);
  while (historyList.children.length > 20) historyList.lastChild.remove();
}

document.querySelectorAll("[data-insert]").forEach((btn) => {
  btn.addEventListener("click", () => insert(btn.dataset.insert));
});

document.getElementById("clear").addEventListener("click", () => {
  expr = "";
  resultEl.textContent = "0";
  render();
});

document.getElementById("backspace").addEventListener("click", () => {
  expr = expr.slice(0, -1);
  justEvaluated = false;
  render();
});

document.getElementById("equals").addEventListener("click", evaluate);

document.getElementById("ans").addEventListener("click", () => {
  if (justEvaluated) expr = "";
  justEvaluated = false;
  expr += String(lastAnswer);
  render();
});

document.getElementById("clearHistory").addEventListener("click", () => {
  historyList.innerHTML = "";
});

angleBtn.addEventListener("click", () => {
  useDegrees = !useDegrees;
  angleBtn.textContent = useDegrees ? "DEG" : "RAD";
});

document.addEventListener("keydown", (e) => {
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
  if (/^[0-9+\-*/.%^!()]$/.test(e.key)) insert(e.key === "*" ? "×" : e.key === "/" ? "÷" : e.key);
  else if (e.key === "Enter" || e.key === "=") evaluate();
  else if (e.key === "Backspace") document.getElementById("backspace").click();
  else if (e.key === "Escape") document.getElementById("clear").click();
});


// ---------- Unit converter (Day 33) ----------
const UNITS = {
  length: {
    mm: { label: "mm", toBase: 0.001 },
    cm: { label: "cm", toBase: 0.01 },
    m: { label: "m", toBase: 1 },
    km: { label: "km", toBase: 1000 },
    in: { label: "inch", toBase: 0.0254 },
    ft: { label: "ft", toBase: 0.3048 },
    yd: { label: "yard", toBase: 0.9144 },
    mi: { label: "mile", toBase: 1609.344 },
  },
  weight: {
    g: { label: "g", toBase: 0.001 },
    kg: { label: "kg", toBase: 1 },
    t: { label: "tonne", toBase: 1000 },
    lb: { label: "lb", toBase: 0.45359237 },
    oz: { label: "oz", toBase: 0.028349523125 },
  },
  temperature: {
    c: { label: "°C" },
    f: { label: "°F" },
    k: { label: "K" },
  },
};
const DEFAULT_PAIR = { length: ["m", "ft"], weight: ["kg", "lb"], temperature: ["c", "f"] };

const convCategory = document.getElementById("convCategory");
const convInput = document.getElementById("convInput");
const convFrom = document.getElementById("convFrom");
const convTo = document.getElementById("convTo");
const convResult = document.getElementById("convResult");
let convValue = null;

function fillUnits() {
  const units = UNITS[convCategory.value];
  for (const select of [convFrom, convTo]) {
    select.innerHTML = "";
    for (const [key, unit] of Object.entries(units)) {
      const option = document.createElement("option");
      option.value = key;
      option.textContent = unit.label;
      select.appendChild(option);
    }
  }
  [convFrom.value, convTo.value] = DEFAULT_PAIR[convCategory.value];
  convert();
}

function convert() {
  const value = parseFloat(convInput.value);
  if (!isFinite(value)) {
    convValue = null;
    convResult.textContent = "—";
    return;
  }
  let result;
  if (convCategory.value === "temperature") {
    const celsius = convFrom.value === "c" ? value
      : convFrom.value === "f" ? ((value - 32) * 5) / 9
      : value - 273.15;
    result = convTo.value === "c" ? celsius
      : convTo.value === "f" ? (celsius * 9) / 5 + 32
      : celsius + 273.15;
  } else {
    const units = UNITS[convCategory.value];
    result = (value * units[convFrom.value].toBase) / units[convTo.value].toBase;
  }
  convValue = Math.round(result * 1e10) / 1e10;
  convResult.textContent = String(convValue);
}

convCategory.addEventListener("change", fillUnits);
convInput.addEventListener("input", convert);
convFrom.addEventListener("change", convert);
convTo.addEventListener("change", convert);
document.getElementById("convSwap").addEventListener("click", () => {
  [convFrom.value, convTo.value] = [convTo.value, convFrom.value];
  if (convValue !== null) convInput.value = String(convValue);
  convert();
});
document.getElementById("convUse").addEventListener("click", () => {
  if (convValue === null) return;
  expr = String(convValue);
  justEvaluated = true;
  render();
  showResult(convValue);
});
fillUnits();

// ---------- Quadratic equation solver (Day 36) ----------
const quadA = document.getElementById("quadA");
const quadB = document.getElementById("quadB");
const quadC = document.getElementById("quadC");
const quadResult = document.getElementById("quadResult");

function fmtNum(n) {
  const rounded = Math.round(n * 1e10) / 1e10;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

function solveQuadratic() {
  const a = parseFloat(quadA.value);
  const b = parseFloat(quadB.value);
  const c = parseFloat(quadC.value);
  if (![a, b, c].every(isFinite)) {
    quadResult.textContent = "Please enter numbers for a, b and c.";
    return;
  }
  if (a === 0) {
    if (b === 0) {
      quadResult.textContent = c === 0
        ? "a = 0 and b = 0: every x is a solution."
        : "a = 0 and b = 0: no solution.";
    } else {
      quadResult.textContent =
        `a = 0, so this is linear: ${fmtNum(b)}x + ${fmtNum(c)} = 0\nx = ${fmtNum(-c / b)}`;
    }
    return;
  }
  const d = b * b - 4 * a * c;
  const head = `Discriminant D = b² − 4ac = ${fmtNum(d)}`;
  if (d > 0) {
    const root = Math.sqrt(d);
    const x1 = (-b + root) / (2 * a);
    const x2 = (-b - root) / (2 * a);
    quadResult.textContent = `${head}\nTwo real roots:\nx₁ = ${fmtNum(x1)}\nx₂ = ${fmtNum(x2)}`;
  } else if (d === 0) {
    quadResult.textContent = `${head}\nOne repeated root:\nx = ${fmtNum(-b / (2 * a))}`;
  } else {
    const real = -b / (2 * a);
    const imag = Math.sqrt(-d) / (2 * Math.abs(a));
    quadResult.textContent =
      `${head}\nNo real roots — complex roots:\nx₁ = ${fmtNum(real)} + ${fmtNum(imag)}i\nx₂ = ${fmtNum(real)} − ${fmtNum(imag)}i`;
  }
}

document.getElementById("quadSolve").addEventListener("click", solveQuadratic);
[quadA, quadB, quadC].forEach((input) => {
  input.addEventListener("input", solveQuadratic);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter") solveQuadratic();
  });
});
solveQuadratic();

// ---------- Physics constants library (Day 39) ----------
// Tap a constant to insert its full-precision value into the expression.
// If the expression already ends with a number, "×" is added automatically,
// so "2" then g becomes "2×(9.80665)".
const CONSTANTS = [
  { symbol: "g", name: "Gravity", value: "9.80665", display: "9.80665 m/s²" },
  { symbol: "c", name: "Speed of light", value: "299792458", display: "2.998×10⁸ m/s" },
  { symbol: "h", name: "Planck constant", value: "6.62607015e-34", display: "6.626×10⁻³⁴ J·s" },
  { symbol: "qₑ", name: "Elementary charge", value: "1.602176634e-19", display: "1.602×10⁻¹⁹ C" },
  { symbol: "Nₐ", name: "Avogadro number", value: "6.02214076e23", display: "6.022×10²³ mol⁻¹" },
  { symbol: "k", name: "Boltzmann constant", value: "1.380649e-23", display: "1.381×10⁻²³ J/K" },
  { symbol: "G", name: "Gravitational constant", value: "6.67430e-11", display: "6.674×10⁻¹¹ N·m²/kg²" },
  { symbol: "R", name: "Gas constant", value: "8.314462618", display: "8.314 J/(mol·K)" },
  { symbol: "ε₀", name: "Vacuum permittivity", value: "8.8541878128e-12", display: "8.854×10⁻¹² F/m" },
  { symbol: "μ₀", name: "Vacuum permeability", value: "1.25663706212e-6", display: "1.257×10⁻⁶ H/m" },
  { symbol: "mₑ", name: "Electron mass", value: "9.1093837015e-31", display: "9.109×10⁻³¹ kg" },
  { symbol: "mₚ", name: "Proton mass", value: "1.67262192369e-27", display: "1.673×10⁻²⁷ kg" },
];

const constantsGrid = document.getElementById("constantsGrid");
const constantsStatus = document.getElementById("constantsStatus");

function insertConstant(constant) {
  if (justEvaluated) expr = "";
  justEvaluated = false;
  if (/[0-9.πe)!%]$/.test(expr)) expr += "×";
  expr += `(${constant.value})`;
  render();
  constantsStatus.textContent =
    `Inserted ${constant.symbol} (${constant.name}) = ${constant.display}`;
}

for (const constant of CONSTANTS) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "constant-btn";
  btn.title = `Insert ${constant.name}: ${constant.display}`;

  const symbol = document.createElement("span");
  symbol.className = "constant-symbol";
  symbol.textContent = constant.symbol;

  const details = document.createElement("span");
  details.className = "constant-details";
  const name = document.createElement("span");
  name.className = "constant-name";
  name.textContent = constant.name;
  const value = document.createElement("span");
  value.className = "constant-value";
  value.textContent = constant.display;
  details.append(name, value);

  btn.append(symbol, details);
  btn.addEventListener("click", () => insertConstant(constant));
  constantsGrid.appendChild(btn);
}

render();
