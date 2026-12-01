import { signal } from '../../../runtime/src/index.js';

type Operation = '+' | '-' | '*' | '/';
const decimal = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/;

export class CalculatorApp {
  readonly left = signal('12');
  readonly right = signal('3');
  readonly operation = signal<Operation>('+');
  readonly result = signal('');
  readonly error = signal('');
  readonly operations = ['+', '-', '*', '/'];

  setOperation(value: string): void {
    if (value === '+' || value === '-' || value === '*' || value === '/') {
      this.operation.set(value);
    }
  }

  calculate(): void {
    this.result.set('');
    this.error.set('');
    const left = this.left.get().trim();
    const right = this.right.get().trim();
    if (!decimal.test(left) || !decimal.test(right)
      || !Number.isFinite(Number(left)) || !Number.isFinite(Number(right))) {
      this.error.set('Enter two finite decimal numbers (use a dot for decimals).');
      return;
    }
    const a = Number(left);
    const b = Number(right);
    if (this.operation.get() === '/' && b === 0) {
      this.error.set('Cannot divide by zero.');
      return;
    }
    let value: number;
    switch (this.operation.get()) {
      case '+': value = a + b; break;
      case '-': value = a - b; break;
      case '*': value = a * b; break;
      case '/': value = a / b; break;
    }
    if (!Number.isFinite(value)) {
      this.error.set('The result exceeds the supported numeric range.');
      return;
    }
    this.result.set(String(value));
  }

  clear(): void {
    this.left.set('');
    this.right.set('');
    this.result.set('');
    this.error.set('');
    this.operation.set('+');
  }
}
