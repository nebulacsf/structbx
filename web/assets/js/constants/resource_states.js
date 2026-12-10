// Lifecycle state shared by databases and tables.
//
// The values mirror src/core/resource_state.h: the backend accepts only these
// four and rejects anything else, so the forms and the badges are built from
// this single list instead of repeating the map in every controller.
//
//   active       full read and write access
//   read_only    read access, every write is rejected
//   maintenance  no data access at all, metadata and settings stay reachable
//   archived     hidden from the listings and unreachable for data
export const ResourceState = Object.freeze({
    Active: "active",
    ReadOnly: "read_only",
    Maintenance: "maintenance",
    Archived: "archived"
});

export const RESOURCE_STATE_OPTIONS = Object.freeze([
    {
        value: ResourceState.Active,
        labelKey: 'resource_state.active',
        hintKey: 'resource_state.active_hint',
        label: 'Active',
        hint: 'The records can be read and changed.'
    },
    {
        value: ResourceState.ReadOnly,
        labelKey: 'resource_state.read_only',
        hintKey: 'resource_state.read_only_hint',
        label: 'Read only',
        hint: 'The records can be read, but nothing can be added, changed or deleted.'
    },
    {
        value: ResourceState.Maintenance,
        labelKey: 'resource_state.maintenance',
        hintKey: 'resource_state.maintenance_hint',
        label: 'Maintenance',
        hint: 'The records are unavailable, but the structure and the settings stay editable.'
    },
    {
        value: ResourceState.Archived,
        labelKey: 'resource_state.archived',
        hintKey: 'resource_state.archived_hint',
        label: 'Archived',
        hint: 'It is hidden from the listings and unreachable; open it by its link to restore it.'
    }
]);

// Maps any stored value to the vocabulary. A legacy or empty value is shown as
// active, exactly like the backend normalizes it.
export function normalizeResourceState(state){
    const found = RESOURCE_STATE_OPTIONS.find(option => option.value === state);
    return found ? found.value : ResourceState.Active;
}

function t_(key, fallback){
    return window.structbxI18n ? window.structbxI18n.t(key) : fallback;
}

export function stateLabelKey(state){
    const normalized = normalizeResourceState(state);
    const option = RESOURCE_STATE_OPTIONS.find(candidate => candidate.value === normalized);
    return option.labelKey;
}

export function stateLabel(state){
    const normalized = normalizeResourceState(state);
    const option = RESOURCE_STATE_OPTIONS.find(candidate => candidate.value === normalized);
    return t_(option.labelKey, option.label);
}

// One color per state, so the same status looks the same in every view.
export function stateBadgeClass(state){
    switch(normalizeResourceState(state)){
        case ResourceState.ReadOnly:
            return 'bg-warning text-dark';
        case ResourceState.Maintenance:
            return 'bg-info text-dark';
        case ResourceState.Archived:
            return 'bg-dark';
        default:
            return 'bg-success';
    }
}
