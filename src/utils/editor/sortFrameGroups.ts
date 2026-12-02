/** 표시 순서만 정렬하며 원본 인덱스는 드래그 앤 드롭용으로 보존합니다. */
export function sortFrameGroups<T extends { tagId?: string | null }>(
    frames: readonly T[],
    tagIds: readonly string[],
    pinnedTagIds: readonly string[],
    groupByTag: boolean,
) {
    const validTags = new Set(tagIds);
    const tagOf = (frame: T) => frame.tagId && validTags.has(frame.tagId) ? frame.tagId : null;
    const firstAppearance = new Map<string, number>();
    frames.forEach((frame, index) => {
        const tag = tagOf(frame);
        if (tag && !firstAppearance.has(tag)) firstAppearance.set(tag, index);
    });
    const pins = new Map(pinnedTagIds.map((id, index) => [id, index]));
    return frames.map((frame, index) => ({ frame, index })).sort((a, b) => {
        const aTag = tagOf(a.frame);
        const bTag = tagOf(b.frame);
        const aPin = aTag ? pins.get(aTag) : undefined;
        const bPin = bTag ? pins.get(bTag) : undefined;
        if (aPin !== undefined || bPin !== undefined) {
            return (aPin ?? Infinity) - (bPin ?? Infinity) || a.index - b.index;
        }
        if (!groupByTag) return a.index - b.index;
        return (aTag ? firstAppearance.get(aTag)! : Infinity)
            - (bTag ? firstAppearance.get(bTag)! : Infinity) || a.index - b.index;
    });
}
