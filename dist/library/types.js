export const slot = (entry) => `skills/${entry.topics[0]}/${entry.item.id.replaceAll("/", "__")}`;
export function sourceUrl({ item, commit, folder }, encode) {
    return `https://github.com/${item.repo}/tree/${commit}${folder ? `/${encode(folder)}` : ""}`;
}
export function groupBy(values, key) {
    const groups = new Map();
    for (const value of values) {
        const group = groups.get(key(value));
        if (group)
            group.push(value);
        else
            groups.set(key(value), [value]);
    }
    return groups;
}
