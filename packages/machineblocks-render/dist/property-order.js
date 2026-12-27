import { parseExpression } from "@blockml/framework";
/** Root names an expression reads (properties, bml:with and bml:each locals). */
export function referencedNames(raw) {
    const names = new Set();
    const parsed = parseExpression(raw);
    if (parsed.ok) {
        collect(parsed.result.ast, names);
    }
    return names;
}
/**
 * Stable topological order: an item follows every item it reads.
 * Items without forward references keep their input order.
 */
export function orderByDependencies(items) {
    const known = new Set(items.map((item) => item.name));
    const placed = new Set();
    const pending = [...items];
    const ordered = [];
    while (pending.length > 0) {
        const index = pending.findIndex((item) => [...item.deps].every((dep) => dep !== item.name && (!known.has(dep) || placed.has(dep))));
        if (index < 0) {
            return { ok: false, cycle: pending.map((item) => item.name) };
        }
        const [next] = pending.splice(index, 1);
        if (next) {
            ordered.push(next);
            placed.add(next.name);
        }
    }
    return { ok: true, items: ordered };
}
function collect(node, names) {
    switch (node.kind) {
        case "property": {
            const segments = node.path.flatMap((segment) => segment.split(".")).filter((segment) => segment.length > 0);
            const head = segments[0] === "#this" ? segments[1] : segments[0];
            if (head && !head.startsWith("@") && !head.startsWith("#")) {
                names.add(head);
            }
            return;
        }
        case "binary":
            collect(node.left, names);
            collect(node.right, names);
            return;
        case "unary":
            collect(node.operand, names);
            return;
        case "conditional":
            collect(node.test, names);
            collect(node.consequent, names);
            collect(node.alternate, names);
            return;
        case "index":
            collect(node.target, names);
            collect(node.index, names);
            return;
        case "call":
            node.args.forEach((arg) => collect(arg, names));
            return;
        case "array":
            node.elements.forEach((element) => collect(element, names));
            return;
        case "object":
            Object.values(node.entries).forEach((entry) => collect(entry, names));
            return;
        case "interpolated":
            node.parts.forEach((part) => collect(part, names));
            return;
        default:
            return;
    }
}
//# sourceMappingURL=property-order.js.map