import { Injectable } from '@nestjs/common';
import { ConditionOperator, RuleCondition } from './rule.schema';

@Injectable()
export class RuleEngineService {
  /** All conditions on a rule must match (AND semantics) for it to fire. */
  matches(conditions: RuleCondition[], payload: Record<string, any>): boolean {
    if (!conditions || conditions.length === 0) return true;
    return conditions.every((c) => this.evaluateCondition(c, payload));
  }

  private evaluateCondition(condition: RuleCondition, payload: Record<string, any>): boolean {
    const actual = this.getByPath(payload, condition.field);

    switch (condition.operator) {
      case ConditionOperator.EQUALS:
        return this.looseEquals(actual, condition.value);

      case ConditionOperator.GREATER_THAN:
        return typeof actual === 'number' || !isNaN(Number(actual))
          ? Number(actual) > Number(condition.value)
          : false;

      case ConditionOperator.CONTAINS:
        if (typeof actual === 'string') return actual.includes(String(condition.value));
        if (Array.isArray(actual)) return actual.includes(condition.value);
        return false;

      default:
        return false;
    }
  }

  private looseEquals(a: any, b: any): boolean {
    // eslint-disable-next-line eqeqeq
    return a == b;
  }

  private getByPath(obj: Record<string, any>, path: string): any {
    return path.split('.').reduce((acc, key) => (acc == null ? undefined : acc[key]), obj);
  }
}
