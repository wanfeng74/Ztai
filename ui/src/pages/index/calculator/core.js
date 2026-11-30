import { Dot, RightParen, Controller, Start, ImplicitRightParen } from './expr/struct.js';
import { Num } from './expr/real.js';
import { AutoMinus, Binary, Prefix } from './expr/op.js';
import { Power } from './expr/macro.js';

// 这个类是计算器的核心，负责管理表达式的输入、验证、处理和计算，以及单位系统的切换和反函数状态的维护。
export default class CalculatorCore {
    constructor() {
        this.exprs = [];
        this.unit = 'rad'; // 'deg' 或 'rad'
        this.isInv = false; // 是否处于反函数状态
        this.result = null; // 计算结果
        this.parensStack = []; // 括号栈
        this.isDotActive = false; // 小数点是否激活
    }

    warmUp() {
        try { this._evaluateExprString('1+1'); } catch (e) { }
    }

    inv() {
        this.isInv = !this.isInv; // 切换反函数状态（事实上只是一个愚蠢的UI耦合）
    }

    toggleUnit() {
        this.unit = this.unit === 'rad' ? 'deg' : 'rad';
    }

    input(expr) {
        this.result = null;

        if (expr instanceof Controller) {
            switch (expr.getExpr()) { // 处理控制类输入
                case 'clear':
                    this.clearExprs();
                    return;
                case 'remove':
                    this.rmExpr();
                    return;
                case 'unit-toggle':
                    this.toggleUnit();
                    return;
                case 'inverse':
                    this.inv();
                    return;
            }
        }

        let lastExpr = this.getLastExpr(); // 获取当前表达式的最后一个元素，以便进行合法性检查和必要的转换

        if (!this.validateExpr(lastExpr, expr)) { return; }

        this.processExpr(lastExpr, expr); // 处理输入的表达式，根据上下文进行必要的转换（如自动负号、隐式括号等），并将其添加到表达式列表中
    }

    getLastExpr() {
        return this.exprs[this.exprs.length - 1] || new Start(); // 如果表达式列表为空，返回一个特殊的 Start 对象，表示表达式的开始状态
    }

    validateExpr(lastExpr, expr) {
        if (
            (lastExpr.willLookAhead && !expr.canProvideBehind) ||
            (expr.willLookBehind && !lastExpr.canProvideAhead) || // 检查当前输入的表达式是否与前一个表达式在语法上兼容（如数字后不能直接跟另一个数字，运算符后必须跟数字或括号等）
            (expr instanceof RightParen && this.parensStack.length === 0) || // 检查右括号是否与最近的左括号匹配
            (expr instanceof ImplicitRightParen && this.parensStack[this.parensStack.length - 1] !== '{') || // 检查隐式右括号是否与最近的隐式左括号（事实上只有根号才会添加一个耦合的隐式左括号）匹配
            (expr instanceof Dot && !(lastExpr instanceof Num)) ||
            (lastExpr instanceof Dot && !(expr instanceof Num)) || // 小数点必须连接在数字之间
            (this.isDotActive && (expr instanceof Dot)) || // 小数点不能连续输入
            (lastExpr.sign === '-' && (expr instanceof AutoMinus)) || // 禁止输入连续的负号以避免歧义
            ((lastExpr instanceof Power) && (expr instanceof Power)) // 禁止连续输入幂运算符以避免歧义
        ) { return false; }

        return true;
    }

    processExpr(lastExpr, expr) {
        if (this.isDotActive && !(expr instanceof Num)) { this.isDotActive = false; } // 如果小数点激活但当前输入不是数字，则取消小数点的激活状态

        if (expr instanceof AutoMinus) {
            if (lastExpr.willLookAhead) {
                expr = new Prefix('-');
            } else {
                expr = new Binary('-');
            }
        } // 处理自动负号：如果当前输入是一个自动负号，根据上下文决定它是一个前缀运算符（如在表达式开头或在另一个运算符后）还是一个二元运算符（如在数字后）。这有助于用户更自然地输入负数。

        if (this.parensStack[this.parensStack.length - 1] === '{' && lastExpr.canProvideAhead && !(expr instanceof Num)) {
            let c = 0;
            while (this.parensStack[this.parensStack.length - c - 1] === '{') { c++ }
            while (c > 0) {
                this.addExpr(new ImplicitRightParen());
                c--;
            }
        } // 处理隐式括号：如果当前输入的表达式前面有一个或多个未闭合的隐式左括号（如根号），并且当前输入的表达式可以合法地跟在这些隐式左括号后面（如数字、函数等），则自动添加相应数量的隐式右括号来闭合这些隐式左括号。这使得用户在输入根号等函数时不必手动输入括号，提升了输入的便捷性。

        this.addExpr(expr);
    }

    addExpr(expr) {
        let lastExpr = this.getLastExpr();

        lastExpr.aheadHooks(expr, this.addExpr.bind(this));
        expr.behindHooks(lastExpr, this.addExpr.bind(this));
        // 在将当前输入的表达式添加到表达式列表之前，先调用前一个表达式的 aheadHooks 和当前表达式的 behindHooks。
        // 这些钩子函数可以根据上下文对输入的表达式进行合法性检查和必要的转换（如自动负号、隐式括号等）。
        // 如果钩子函数需要修改输入的表达式或添加新的表达式，可以通过传入的 addExpr 函数来实现。

        this.exprs.push(expr);
        expr.addHooks(this);
    }


    rmExpr() {
        if (this.exprs.length === 0) return;

        let expr = this.exprs.pop();

        expr.removeHooks(this); // 在将当前表达式从表达式列表中移除之前，先调用它的 removeHooks 来撤销它对计算器状态的影响（如括号栈、小数点状态等）
        if (this.getLastExpr() instanceof ImplicitRightParen) { this.rmExpr(); }
        // 如果移除一个表达式后，新的最后一个表达式是一个隐式右括号，则继续移除它。这是因为隐式右括号是自动添加的，不应该单独存在。
    }

    clearExprs() {
        this.exprs = [];
        this.parensStack = [];
        this.isDotActive = false;
    }

    getExprs() {
        // 将当前的表达式列表转换成一个字符串，以便传递给 math.js 进行计算。这个函数会将每个表达式对象的 getExpr 方法返回的字符串连接起来，并在末尾添加与 parensStack 中未闭合的括号数量相对应的右括号，以确保表达式的完整性。
        return this.exprs.map(expr => expr.getExpr()).join('') + ')'.repeat(this.parensStack.length);
    }

    evaluate() {
        // 该方法负责计算当前表达式的结果。
        // 如果求值成功，它会将结果转换成一个适合显示的字符串存储在 this.result 中，并返回 true；
        // 如果求值过程中发生错误（如语法错误、定义域错误等），它会将 this.result 设置为一个表示错误的字符串，并返回 false。
        // 在进行计算之前，先检查当前表达式的最后一个元素是否在语法上需要一个后续表达式来完成（如数字后必须跟运算符，函数名后必须跟括号等）。如果需要但没有，则返回 null，表示当前表达式不完整，无法计算。

        const EPS = 1e-12; // 定义一个小的阈值，用于处理数值计算中的精度问题，如判断一个数是否接近于零或一个整数。

        let lastExpr = this.getLastExpr();
        if (lastExpr.willLookAhead) {
            return null;
        } // 

        let exprsStr = this.getExprs(); // 获取当前表达式的字符串表示。这个字符串表示已经包含了必要的括号来确保表达式的完整性。

        try {
            let num = Number(this._evaluateExprString(exprsStr));

            if (Number.isNaN(num)) {
                this.result = '不合法的计算';
                return false;
            } // 如果计算结果是 NaN，则表示输入的表达式在数学上不合法（如 0 除以 0、负数的平方根等）。

            if (!Number.isFinite(num)) {
                this.result = '定义域错误';
                return false;
            } // 如果计算结果是无穷大或负无穷大，则表示输入的表达式在实数范围内没有定义。

            if (Math.abs(num) < EPS) {
                num = 0;
            } // 如果计算结果的绝对值小于一个小的阈值，则将其视为零。这是为了避免由于数值计算中的精度问题而得到一个非常小的非零数。

            let nearestInt = Math.round(num);
            if (Math.abs(num - nearestInt) < EPS) {
                num = nearestInt;
            } // 如果计算结果与它的最近整数之间的差的绝对值小于一个小的阈值，则将计算结果视为这个整数。这是为了避免由于数值计算中的精度问题而得到一个非常接近整数但不完全等于整数的数。

            if (!Number.isFinite(num) || Number.isNaN(num)) {
                this.result = '不合法的计算';
                return false;
            } // 兜底操作，如果计算结果仍然是无穷大、负无穷大或 NaN，则表示输入的表达式在数学上不合法。

            if (Number.isInteger(num)) {
                this.result = num.toString();
            } else {
                this.result = num
                    .toPrecision(12)
                    .replace(/(\.\d*?[1-9])0+$/, '$1')
                    .replace(/\.0+$/, '');
            }
            // 将计算结果转换成一个适合显示的字符串。
            // 如果结果是一个整数，则直接转换成字符串；
            // 如果结果是一个小数，则使用 toPrecision(12) 来限制其有效数字，并通过正则表达式去掉末尾多余的零和小数点。

            return true;

        } catch (e) {
            this.result = '定义域错误';
            return false; // 如果在计算过程中发生任何错误（如语法错误、定义域错误等），将 this.result 设置为一个表示错误的字符串，并返回 false。
        }
    }

    _degToRad(x) {
        return (x * Math.PI) / 180;
    }

    _radToDeg(x) {
        return (x * 180) / Math.PI;
    }

    _factorial(x) {
        const EPS = 1e-12;
        if (!Number.isFinite(x)) throw new Error('factorial invalid');
        const n = Math.round(x);
        if (Math.abs(x - n) > EPS) throw new Error('factorial non-int');
        if (n < 0) throw new Error('factorial negative');
        if (n > 170) throw new Error('factorial overflow');
        let r = 1;
        for (let i = 2; i <= n; i++) r *= i;
        return r;
    }

    _callFunc(name, x) {
        const EPS = 1e-12;
        if (!Number.isFinite(x)) throw new Error('invalid arg');

        switch (name) {
            case 'sin':
                return Math.sin(this.unit === 'deg' ? this._degToRad(x) : x);
            case 'cos':
                return Math.cos(this.unit === 'deg' ? this._degToRad(x) : x);
            case 'tan': {
                const angle = this.unit === 'deg' ? this._degToRad(x) : x;
                const cosv = Math.cos(angle);
                if (Math.abs(cosv) < EPS) throw new Error('tan undefined');
                return Math.tan(angle);
            }
            case 'asin': {
                const v = Math.asin(x);
                return this.unit === 'deg' ? this._radToDeg(v) : v;
            }
            case 'acos': {
                const v = Math.acos(x);
                return this.unit === 'deg' ? this._radToDeg(v) : v;
            }
            case 'atan': {
                const v = Math.atan(x);
                return this.unit === 'deg' ? this._radToDeg(v) : v;
            }
            case 'log':
                return Math.log(x);
            case 'log10': {
                if (typeof Math.log10 === 'function') return Math.log10(x);
                return Math.log(x) / Math.LN10;
            }
            case 'sqrt':
                return Math.sqrt(x);
            case 'cbrt': {
                if (typeof Math.cbrt === 'function') return Math.cbrt(x);
                if (x === 0) return 0;
                return x < 0 ? -Math.pow(-x, 1 / 3) : Math.pow(x, 1 / 3);
            }
            default:
                throw new Error('unknown func');
        }
    }

    _tokenize(expr) {
        const tokens = [];
        let i = 0;

        const isDigit = (ch) => ch >= '0' && ch <= '9';
        const isAlpha = (ch) => (ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z') || ch === '_';

        while (i < expr.length) {
            const ch = expr[i];
            if (ch === ' ' || ch === '\n' || ch === '\r' || ch === '\t') { i++; continue; }

            if (isDigit(ch) || ch === '.') {
                let start = i;
                let dotSeen = ch === '.';
                i++;
                while (i < expr.length) {
                    const c = expr[i];
                    if (isDigit(c)) { i++; continue; }
                    if (c === '.') {
                        if (dotSeen) break;
                        dotSeen = true;
                        i++;
                        continue;
                    }
                    break;
                }
                const raw = expr.slice(start, i);
                if (raw === '.') throw new Error('invalid number');
                const num = Number(raw);
                if (Number.isNaN(num)) throw new Error('invalid number');
                tokens.push({ t: 'num', v: num });
                continue;
            }

            if (isAlpha(ch)) {
                let start = i;
                i++;
                while (i < expr.length && (isAlpha(expr[i]) || isDigit(expr[i]))) i++;
                const name = expr.slice(start, i);
                tokens.push({ t: 'id', v: name });
                continue;
            }

            if (ch === '(' || ch === ')') {
                tokens.push({ t: 'paren', v: ch });
                i++;
                continue;
            }

            if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^' || ch === '!') {
                tokens.push({ t: 'op', v: ch });
                i++;
                continue;
            }

            throw new Error('invalid char');
        }

        return tokens;
    }

    _evaluateExprString(expr) {
        const tokens = this._tokenize(expr);

        const processed = [];
        for (let i = 0; i < tokens.length; i++) {
            const tok = tokens[i];
            if (tok.t === 'id') {
                const next = tokens[i + 1];
                if (next && next.t === 'paren' && next.v === '(') {
                    processed.push({ t: 'func', v: tok.v });
                    continue;
                }
            }
            processed.push(tok);
        }

        const out = [];
        const stack = [];

        const prec = (op) => {
            switch (op) {
                case '!': return 5;
                case '^': return 4;
                case 'u-': return 3;
                case '*':
                case '/': return 2;
                case '+':
                case '-': return 1;
                default: return 0;
            }
        };
        const isRightAssoc = (op) => op === '^' || op === 'u-';

        let prev = null;
        for (let idx = 0; idx < processed.length; idx++) {
            const tok = processed[idx];
            if (tok.t === 'num') { out.push(tok); prev = tok; continue; }
            if (tok.t === 'id') { out.push(tok); prev = tok; continue; }
            if (tok.t === 'func') { stack.push(tok); prev = tok; continue; }

            if (tok.t === 'paren') {
                if (tok.v === '(') {
                    stack.push(tok);
                } else {
                    while (stack.length && !(stack[stack.length - 1].t === 'paren' && stack[stack.length - 1].v === '(')) {
                        out.push(stack.pop());
                    }
                    if (!stack.length) throw new Error('mismatched paren');
                    stack.pop();
                    if (stack.length && stack[stack.length - 1].t === 'func') out.push(stack.pop());
                }
                prev = tok;
                continue;
            }

            if (tok.t === 'op') {
                let op = tok.v;
                if (op === '-') {
                    const isUnary = !prev || (prev.t === 'op' && prev.v !== '!') || (prev.t === 'paren' && prev.v === '(') || prev.t === 'func';
                    if (isUnary) op = 'u-';
                }

                if (op === '!') {
                    stack.push({ t: 'op', v: op });
                    prev = { t: 'op', v: op };
                    continue;
                }

                while (stack.length) {
                    const top = stack[stack.length - 1];
                    if (top.t !== 'op') break;
                    const pTop = prec(top.v);
                    const pCur = prec(op);
                    if (pTop > pCur || (pTop === pCur && !isRightAssoc(op))) {
                        out.push(stack.pop());
                        continue;
                    }
                    break;
                }
                stack.push({ t: 'op', v: op });
                prev = { t: 'op', v: op };
                continue;
            }

            throw new Error('invalid token');
        }

        while (stack.length) {
            const top = stack.pop();
            if (top.t === 'paren') throw new Error('mismatched paren');
            out.push(top);
        }

        const st = [];
        for (let i = 0; i < out.length; i++) {
            const tok = out[i];
            if (tok.t === 'num') { st.push(tok.v); continue; }
            if (tok.t === 'id') {
                if (tok.v === 'pi') { st.push(Math.PI); continue; }
                if (tok.v === 'e') { st.push(Math.E); continue; }
                throw new Error('unknown id');
            }
            if (tok.t === 'func') {
                if (st.length < 1) throw new Error('stack underflow');
                const x = st.pop();
                const v = this._callFunc(tok.v, x);
                st.push(v);
                continue;
            }
            if (tok.t === 'op') {
                switch (tok.v) {
                    case 'u-': {
                        if (st.length < 1) throw new Error('stack underflow');
                        st.push(-st.pop());
                        break;
                    }
                    case '!': {
                        if (st.length < 1) throw new Error('stack underflow');
                        st.push(this._factorial(st.pop()));
                        break;
                    }
                    case '+':
                    case '-':
                    case '*':
                    case '/':
                    case '^': {
                        if (st.length < 2) throw new Error('stack underflow');
                        const b = st.pop();
                        const a = st.pop();
                        let r;
                        if (tok.v === '+') r = a + b;
                        else if (tok.v === '-') r = a - b;
                        else if (tok.v === '*') r = a * b;
                        else if (tok.v === '/') r = a / b;
                        else r = Math.pow(a, b);
                        st.push(r);
                        break;
                    }
                    default:
                        throw new Error('unknown op');
                }
                continue;
            }
            throw new Error('invalid rpn token');
        }

        if (st.length !== 1) throw new Error('invalid expr');
        return st[0];
    }

    getDisplay() {
        if (this.result !== null) {
            return this.result;
        }

        if (this.exprs.length === 0) {
            return '0';
        }

        return this.exprs.map(expr => expr.getDisplay()).join('');
    }
}
