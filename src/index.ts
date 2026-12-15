import stylelint from 'stylelint';
import * as rules from './rules/index.ts';

export * from './create-define-rules/index.ts';
export type {
	BlankLineCondition, BlankLineItemScope, BlankLineMode, BlankLinePolicy, BlankLineRule, BlankLines,
	OrderSort, OrderSortContainer, OrderSortContext, OrderSorter, OrderSortFamily, OrderSortItem,
	OrderSortPreset, PropertiesGroup, PropertiesSequence, SelectorListOrder, SelectorListSequence,
	UnspecifiedOrderOptions,
} from './rules/order/order.types.ts';

export default Object.values(rules)
	.map((rule) => stylelint.createPlugin(rule.ruleName, rule));
