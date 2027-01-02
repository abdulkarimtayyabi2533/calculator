// Scientific Calculator — recursive-descent parser, no eval().
// Supports: + − × ÷ % ^ ! parentheses, sin cos tan (and inverses),
// ln log √, constants π e, physics constants library, scientific
// notation (e.g. 6.626e-34), DEG/RAD mode, Ans, a graph plotter
// for y = f(x) (variable x + implicit multiplication, e.g. 2x, 2sin(x)),
// and a statistics mode (mean/median/mode, population σ and sample s).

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
    // Variable for the graph plotter. Checked before function names so
    // "x" is never swallowed into a name; no function name contains x.
    if (ch === "x" || ch === "X") { tokens.push({ type: "var", value: "x" }); i++; continue; }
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
// xValue is only supplied by the graph plotter (one value per sample
// point); ordinary calculations pass nothing, so a stray x errors.
function parse(input, xValue) {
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
    while (peek()) {
      const token = peek();
      if (token.type === "op" && ["*", "/", "%"].includes(token.value)) {
        const op = next().value;
        const rhs = parsePower();
        if (op === "*") value *= rhs;
        else if (op === "/") {
          if (rhs === 0) throw new Error("Division by zero");
          value /= rhs;
        } else value %= rhs;
      } else if (
        // Implicit multiplication: 2x, 2(x+1), x(x-1), 2sin(x), 2π.
        token.type === "num" || token.type === "var" || token.type === "fn" ||
        (token.type === "op" && token.value === "(")
      ) {
        value *= parsePower();
      } else break;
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
    if (token.type === "var") {
      if (typeof xValue !== "number") throw new Error("x has no value here");
      return xValue;
    }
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
  updateGraphMode();
  plotGraph();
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

// ---------- Graph plotter (Day 42) ----------
// Plots y = f(x) for x in [-10, 10] on a canvas. Each sample point is
// evaluated on its own: points where f is undefined (1/x at 0, log(x)
// for x <= 0, tan asymptotes, ...) break the drawn path instead of
// aborting the graph or connecting across the gap.
const graphInput = document.getElementById("graphInput");
const graphCanvas = document.getElementById("graphCanvas");
const graphStatus = document.getElementById("graphStatus");
const graphMode = document.getElementById("graphMode");
const GRAPH_X_MIN = -10;
const GRAPH_X_MAX = 10;

function updateGraphMode() {
  graphMode.textContent = useDegrees
    ? "DEG mode — switch to RAD for trig graphs"
    : "RAD mode";
}

function niceStep(span) {
  const steps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000];
  for (const step of steps) if (span / step <= 8) return step;
  return Math.pow(10, Math.ceil(Math.log10(span / 8)));
}

function fmtTick(value) {
  const rounded = Math.round(value * 100) / 100;
  return String(Object.is(rounded, -0) ? 0 : rounded);
}

function plotGraph() {
  const raw = graphInput.value.trim();
  const ctx = graphCanvas.getContext("2d");

  // Size the canvas to its CSS box, scaled by devicePixelRatio so the
  // graph stays crisp on phones and fits the card width.
  const cssWidth = graphCanvas.clientWidth || 320;
  const cssHeight = 240;
  const dpr = window.devicePixelRatio || 1;
  graphCanvas.width = Math.round(cssWidth * dpr);
  graphCanvas.height = Math.round(cssHeight * dpr);
  graphCanvas.style.height = cssHeight + "px";
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cssWidth, cssHeight);

  if (!raw) {
    graphStatus.textContent = "Type a function of x, e.g. x^2, sin(x) or 1/x.";
    return;
  }
  const jsExpr = [...raw].map((c) => DISPLAY_MAP[c] || c).join("");

  // Sample point by point; undefined points become gaps (null).
  const samples = 800;
  const points = [];
  const finiteYs = [];
  for (let s = 0; s <= samples; s++) {
    const x = GRAPH_X_MIN + ((GRAPH_X_MAX - GRAPH_X_MIN) * s) / samples;
    let y = null;
    try {
      const value = parse(jsExpr, x);
      if (isFinite(value)) y = value;
    } catch {
      y = null;
    }
    points.push({ x, y });
    if (y !== null) finiteYs.push(y);
  }

  if (finiteYs.length === 0) {
    graphStatus.textContent =
      "Could not plot that — check the expression (use x, e.g. x^2 or sin(x)).";
    return;
  }

  // Robust y-range from percentiles, so x^2, 1/x and tan(x) do not
  // squash the interesting part of the graph flat.
  const sorted = [...finiteYs].sort((a, b) => a - b);
  const pct = (p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
  let yMin = pct(0.02);
  let yMax = pct(0.98);
  if (yMax - yMin < 1e-9) {
    const pad = Math.max(1, Math.abs(yMax) * 0.1);
    yMin -= pad;
    yMax += pad;
  } else {
    const pad = (yMax - yMin) * 0.1;
    yMin -= pad;
    yMax += pad;
  }
  if (yMin > 0 && yMin < yMax - yMin) yMin = 0;
  if (yMax < 0 && -yMax < yMax - yMin) yMax = 0;

  const padL = 34, padR = 8, padT = 8, padB = 20;
  const plotW = cssWidth - padL - padR;
  const plotH = cssHeight - padT - padB;
  const toPxX = (x) => padL + ((x - GRAPH_X_MIN) / (GRAPH_X_MAX - GRAPH_X_MIN)) * plotW;
  const toPxY = (y) => padT + ((yMax - y) / (yMax - yMin)) * plotH;

  // Grid + tick labels.
  ctx.font = "10px system-ui, sans-serif";
  ctx.lineWidth = 1;
  for (let gx = GRAPH_X_MIN; gx <= GRAPH_X_MAX; gx += 2) {
    const px = toPxX(gx);
    ctx.strokeStyle = gx === 0 ? "rgba(88, 28, 135, 0.65)" : "rgba(147, 51, 234, 0.18)";
    ctx.beginPath();
    ctx.moveTo(px, padT);
    ctx.lineTo(px, padT + plotH);
    ctx.stroke();
    ctx.fillStyle = "#6b21a8";
    ctx.textAlign = "center";
    ctx.fillText(String(gx), px, cssHeight - 6);
  }
  const yStep = niceStep(yMax - yMin);
  for (let gy = Math.ceil(yMin / yStep) * yStep; gy <= yMax; gy += yStep) {
    const py = toPxY(gy);
    ctx.strokeStyle = Math.abs(gy) < 1e-9
      ? "rgba(88, 28, 135, 0.65)" : "rgba(147, 51, 234, 0.18)";
    ctx.beginPath();
    ctx.moveTo(padL, py);
    ctx.lineTo(padL + plotW, py);
    ctx.stroke();
    ctx.fillStyle = "#6b21a8";
    ctx.textAlign = "right";
    ctx.fillText(fmtTick(gy), padL - 4, py + 3);
  }

  // The curve itself, breaking at gaps, out-of-range points and
  // asymptote jumps so separate branches stay separate.
  ctx.strokeStyle = "#7e22ce";
  ctx.lineWidth = 2.2;
  ctx.lineJoin = "round";
  ctx.beginPath();
  let drawing = false;
  let prevY = null;
  for (const point of points) {
    if (point.y === null || point.y < yMin || point.y > yMax ||
        (drawing && prevY !== null && Math.abs(point.y - prevY) > (yMax - yMin) * 1.5)) {
      drawing = false;
      prevY = null;
      continue;
    }
    const px = toPxX(point.x);
    const py = toPxY(point.y);
    if (!drawing) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
    drawing = true;
    prevY = point.y;
  }
  ctx.stroke();

  graphStatus.textContent =
    `y = ${raw}  ·  x from ${GRAPH_X_MIN} to ${GRAPH_X_MAX}  ·  ${useDegrees ? "DEG" : "RAD"} mode`;
}

document.getElementById("graphPlot").addEventListener("click", plotGraph);
graphInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") plotGraph();
});
document.querySelectorAll("[data-graph-preset]").forEach((btn) => {
  btn.addEventListener("click", () => {
    graphInput.value = btn.dataset.graphPreset;
    plotGraph();
  });
});
window.addEventListener("resize", plotGraph);
updateGraphMode();
plotGraph();

// ---------- Statistics (Day 45) ----------
// Type a list of numbers separated by commas and/or spaces; results
// update live. Both standard deviations are shown, clearly labelled:
// population σ (divide by n) and sample s (divide by n − 1, the one
// lab readings usually need).
const statsInput = document.getElementById("statsInput");
const statsResult = document.getElementById("statsResult");
const STATS_NUMBER = /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/;

function updateStatistics() {
  // Empty tokens (trailing comma, double spaces) are ignored so they
  // never become 0; anything else must be a strict number, so "5a"
  // is reported instead of being silently read as 5.
  const tokens = statsInput.value.split(/[\s,]+/).filter((t) => t !== "");
  if (tokens.length === 0) {
    statsResult.textContent =
      "Enter numbers separated by commas or spaces, e.g. 2, 4, 4, 4, 5, 5, 7, 9.";
    return;
  }
  const values = [];
  for (const token of tokens) {
    const normalized = token.replace(/−/g, "-");
    const value = STATS_NUMBER.test(normalized) ? Number(normalized) : NaN;
    if (!isFinite(value)) {
      statsResult.textContent = `"${token}" is not a number — please fix it.`;
      return;
    }
    values.push(value);
  }

  const n = values.length;
  const sum = values.reduce((total, v) => total + v, 0);
  const mean = sum / n;
  // Median from a sorted copy, so the entered order is untouched.
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(n / 2);
  const median = n % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  const min = sorted[0];
  const max = sorted[n - 1];

  const frequencies = new Map();
  for (const v of values) frequencies.set(v, (frequencies.get(v) || 0) + 1);
  const maxFrequency = Math.max(...frequencies.values());
  const modes = [...frequencies.entries()]
    .filter(([, count]) => count === maxFrequency)
    .map(([v]) => v)
    .sort((a, b) => a - b);
  const modeText = maxFrequency === 1 && n > 1
    ? "— (no value repeats)"
    : modes.map(formatResult).join(", ");

  const squaredDeviations = values.reduce((total, v) => total + (v - mean) ** 2, 0);
  const populationSd = Math.sqrt(squaredDeviations / n);
  // Sample s divides by n − 1, so it is undefined for a single value.
  const sampleSdText = n > 1 ? formatResult(Math.sqrt(squaredDeviations / (n - 1))) : "—";

  if (![sum, mean, median, populationSd].every(isFinite)) {
    statsResult.textContent = "Those numbers are too large to summarise.";
    return;
  }

  statsResult.textContent =
    `Count (n) = ${n}\n` +
    `Sum = ${formatResult(sum)}\n` +
    `Mean = ${formatResult(mean)}\n` +
    `Median = ${formatResult(median)}\n` +
    `Mode = ${modeText}\n` +
    `Min = ${formatResult(min)} · Max = ${formatResult(max)} · Range = ${formatResult(max - min)}\n` +
    `Population σ = ${formatResult(populationSd)}\n` +
    `Sample s = ${sampleSdText}`;
}

statsInput.addEventListener("input", updateStatistics);
updateStatistics();

render();
