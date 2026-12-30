let onUnauthorizedHandler = null;
export function setUnauthorizedHandler(fn) {
    onUnauthorizedHandler = fn;
}
async function request(url, options) {
    const res = await fetch(url, {
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
        ...options,
    });
    if (!res.ok) {
        let msg = `HTTP ${res.status}`;
        let requiresSetup = false;
        try {
            const err = await res.json();
            msg = err.detail || err.error || err.message || msg;
            requiresSetup = Boolean(err.requires_setup);
        }
        catch {
            /* ignore */
        }
        if (res.status === 401 && !url.startsWith('/api/auth/') && onUnauthorizedHandler) {
            onUnauthorizedHandler(requiresSetup);
        }
        throw new Error(msg);
    }
    return (await res.json());
}
export const api = {
    authStatus: () => request('/api/auth/status'),
    authSetup: (password) => request('/api/auth/setup', {
        method: 'POST',
        body: JSON.stringify({ password }),
    }),
    authLogin: (password) => request('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ password }),
    }),
    authLogout: () => request('/api/auth/logout', { method: 'POST' }),
    authChangePassword: (new_password, current_password) => request('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ current_password, new_password }),
    }),
    authDisable: (current_password) => request('/api/auth/disable', {
        method: 'POST',
        body: JSON.stringify({ current_password }),
    }),
    dashboard: () => request('/api/dashboard'),
    updateProfile: (body) => request('/api/profile', { method: 'PUT', body: JSON.stringify(body) }),
    allocateStat: (stat, points = 1) => request('/api/profile/allocate-stat', {
        method: 'POST',
        body: JSON.stringify({ stat, points }),
    }),
    progression: () => request('/api/progression'),
    saveCheckup: (body) => request('/api/checkup', {
        method: 'POST',
        body: JSON.stringify(body),
    }),
    quests: () => request('/api/quests'),
    createQuestTemplate: (body) => request('/api/quests/templates', { method: 'POST', body: JSON.stringify(body) }),
    updateQuestTemplate: (id, body) => request(`/api/quests/templates/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
    deleteQuestTemplate: (id) => request(`/api/quests/templates/${id}`, { method: 'DELETE' }),
    questProgress: (id, body) => request(`/api/quests/${id}/progress`, { method: 'POST', body: JSON.stringify(body) }),
    todos: (params = {}) => {
        const qs = new URLSearchParams();
        if (params.status)
            qs.set('status', params.status);
        if (params.priority)
            qs.set('priority', params.priority);
        if (params.category)
            qs.set('category', params.category);
        if (params.q)
            qs.set('q', params.q);
        return request(`/api/todos?${qs.toString()}`);
    },
    createTodo: (body) => request('/api/todos', { method: 'POST', body: JSON.stringify(body) }),
    updateTodo: (id, body) => request(`/api/todos/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
    deleteTodo: (id) => request(`/api/todos/${id}`, { method: 'DELETE' }),
    finance: (params = {}) => {
        const qs = new URLSearchParams();
        if (params.month)
            qs.set('month', params.month);
        if (params.tx_type)
            qs.set('tx_type', params.tx_type);
        if (params.q)
            qs.set('q', params.q);
        return request(`/api/finance?${qs.toString()}`);
    },
    createTransaction: (body) => request('/api/finance/transactions', { method: 'POST', body: JSON.stringify(body) }),
    deleteTransaction: (id) => request(`/api/finance/transactions/${id}`, { method: 'DELETE' }),
    createGoal: (body) => request('/api/finance/goals', { method: 'POST', body: JSON.stringify(body) }),
    depositGoal: (id, amount) => request(`/api/finance/goals/${id}/deposit`, {
        method: 'POST',
        body: JSON.stringify({ amount }),
    }),
    deleteGoal: (id) => request(`/api/finance/goals/${id}`, { method: 'DELETE' }),
    notes: (params = {}) => {
        const qs = new URLSearchParams();
        if (params.category)
            qs.set('category', params.category);
        if (params.q)
            qs.set('q', params.q);
        return request(`/api/notes?${qs.toString()}`);
    },
    createNote: (body) => request('/api/notes', {
        method: 'POST',
        body: JSON.stringify(body),
    }),
    updateNote: (id, body) => request(`/api/notes/${id}`, { method: 'PUT', body: JSON.stringify(body) }),
    deleteNote: (id) => request(`/api/notes/${id}`, { method: 'DELETE' }),
    study: () => request('/api/study'),
    logStudySession: (body) => request('/api/study/sessions', { method: 'POST', body: JSON.stringify(body) }),
    deleteStudySession: (id) => request(`/api/study/sessions/${id}`, { method: 'DELETE' }),
    createFlashcard: (body) => request('/api/study/flashcards', { method: 'POST', body: JSON.stringify(body) }),
    reviewFlashcard: (id, rating) => request(`/api/study/flashcards/${id}/review`, {
        method: 'POST',
        body: JSON.stringify({ rating }),
    }),
    deleteFlashcard: (id) => request(`/api/study/flashcards/${id}`, { method: 'DELETE' }),
    chatHistory: () => request('/api/chat/history'),
    chatSend: (message) => request('/api/chat/send', { method: 'POST', body: JSON.stringify({ message }) }),
    chatClear: () => request('/api/chat/clear', { method: 'DELETE' }),
    saveAISettings: (body) => request('/api/chat/settings', { method: 'PUT', body: JSON.stringify(body) }),
    testAIConnection: () => request('/api/chat/test', {
        method: 'POST',
    }),
    search: (q) => request(`/api/search?q=${encodeURIComponent(q)}`),
};
