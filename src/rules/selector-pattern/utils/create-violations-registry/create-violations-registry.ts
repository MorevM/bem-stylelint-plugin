import type { AtRule, Document, Node, Rule } from 'postcss';
import type { EntityType } from '#modules/bem';

type Violation = {
	node: Rule | AtRule;
	type: EntityType;
	selector: string;
	value: string;
};

export const createViolationsRegistry = () => {
	const violations: Violation[] = [];

	const hasParentViolation = (
		node: Violation['node'],
		selector: string,
		type: EntityType,
		value: string,
	) => {
		let current: Document | Node | undefined = node;
		while (current) {
			// eslint-disable-next-line no-loop-func -- Trust me it's safe here
			if (violations.some((violation) => {
				return violation.node === current
					&& type === violation.type
					&& value === violation.value
					&& selector.startsWith(violation.selector);
			})
			) {
				return true;
			}

			current = current.parent;
		}
		return false;
	};

	return { violations, hasParentViolation };
};
