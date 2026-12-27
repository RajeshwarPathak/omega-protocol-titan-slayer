// =============================================================================
// OMEGA PROTOCOL — Supabase Cloud Accounts, Save Sync & Global Leaderboard
// Zero external dependencies (pure fetch REST). Uses publishable key only.
// =============================================================================

'use strict';

class OmegaCloud {
    constructor() {
        this.url = 'https://srnwvsgpcfyzmtdxmbxi.supabase.co';
        this.key = 'sb_publishable_FS9CxTEc3kqEI9jH7KCA6w_oVwY2G8M';
        this.session = null; // { access_token, refresh_token, expires_at, user: { id, email, username } }
        this._loadSession();
    }

    _loadSession() {
        try {
            const raw = JSON.parse(localStorage.getItem('omega_cloud_session') || 'null');
            if (raw && raw.access_token && raw.user && raw.user.id) {
                this.session = raw;
            }
        } catch (_) {}
    }

    _saveSession(data) {
        if (!data || !data.access_token || !data.user) return null;
        const meta = data.user.user_metadata || {};
        const fallbackName = (data.user.email || 'PILOT').split('@')[0].slice(0, 20);
        const username = (meta.username || this._pendingName || fallbackName).trim().slice(0, 24);
        this.session = {
            access_token: data.access_token,
            refresh_token: data.refresh_token || '',
            expires_at: data.expires_at ? data.expires_at * 1000 : (Date.now() + ((data.expires_in || 3600) * 1000)),
            user: {
                id: data.user.id,
                email: data.user.email || '',
                username: username.length >= 2 ? username : 'PILOT'
            }
        };
        localStorage.setItem('omega_cloud_session', JSON.stringify(this.session));
        return this.session;
    }

    clearSession() {
        this.session = null;
        localStorage.removeItem('omega_cloud_session');
    }

    isLoggedIn() {
        return !!(this.session && this.session.user && this.session.user.id);
    }

    getUser() {
        return this.session ? this.session.user : null;
    }

    _headers(authToken = null, extra = {}) {
        const h = {
            'apikey': this.key,
            'Content-Type': 'application/json',
            ...extra
        };
        if (authToken) h['Authorization'] = `Bearer ${authToken}`;
        return h;
    }

    async _ensureToken() {
        if (!this.session) return null;
        if (Date.now() < (this.session.expires_at - 45000)) {
            return this.session.access_token;
        }
        if (!this.session.refresh_token) return this.session.access_token;
        try {
            const res = await fetch(`${this.url}/auth/v1/token?grant_type=refresh_token`, {
                method: 'POST',
                headers: this._headers(),
                body: JSON.stringify({ refresh_token: this.session.refresh_token })
            });
            if (!res.ok) {
                this.clearSession();
                return null;
            }
            const data = await res.json();
            this._saveSession(data);
            return this.session.access_token;
        } catch (_) {
            return this.session.access_token;
        }
    }

    async signUp(email, password, username) {
        const cleanName = (username || '').trim().slice(0, 24);
        if (cleanName.length < 2) throw new Error('Callsign must be at least 2 characters.');
        if (!email || !email.includes('@')) throw new Error('Enter a valid email address.');
        if (!password || password.length < 6) throw new Error('Password must be at least 6 characters.');

        this._pendingName = cleanName;
        const res = await fetch(`${this.url}/auth/v1/signup`, {
            method: 'POST',
            headers: this._headers(),
            body: JSON.stringify({
                email: email.trim(),
                password,
                data: { username: cleanName }
            })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            throw new Error(data.msg || data.error_description || data.message || 'Sign up failed.');
        }
        if (data.access_token && data.user) {
            const s = this._saveSession(data);
            this._pendingName = null;
            return { session: s, needsConfirm: false };
        }
        this._pendingName = null;
        return { session: null, needsConfirm: true };
    }

    async signIn(email, password) {
        if (!email || !password) throw new Error('Enter both email and password.');
        const res = await fetch(`${this.url}/auth/v1/token?grant_type=password`, {
            method: 'POST',
            headers: this._headers(),
            body: JSON.stringify({ email: email.trim(), password })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
            throw new Error(data.error_description || data.msg || data.message || 'Invalid email or password.');
        }
        return this._saveSession(data);
    }

    async signOut() {
        const token = await this._ensureToken();
        if (token) {
            fetch(`${this.url}/auth/v1/logout`, {
                method: 'POST',
                headers: this._headers(token)
            }).catch(() => {});
        }
        this.clearSession();
    }

    async fetchSave() {
        const token = await this._ensureToken();
        if (!token || !this.session) return null;
        const uid = encodeURIComponent(this.session.user.id);
        const res = await fetch(`${this.url}/rest/v1/omega_saves?user_id=eq.${uid}&select=*`, {
            headers: this._headers(token)
        });
        if (!res.ok) throw new Error('Failed to load cloud save.');
        const rows = await res.json();
        return rows && rows.length > 0 ? rows[0] : null;
    }

    async pushSave(payload) {
        const token = await this._ensureToken();
        if (!token || !this.session) return null;
        const body = {
            user_id: this.session.user.id,
            username: this.session.user.username,
            best_score: Math.max(0, Math.round(payload.best_score || 0)),
            best_wave: Math.max(1, Math.round(payload.best_wave || 1)),
            total_kills: Math.max(0, Math.round(payload.total_kills || 0)),
            unlocked_mechs: Array.isArray(payload.unlocked_mechs) ? payload.unlocked_mechs : ['vanguard'],
            mech_levels: payload.mech_levels || { vanguard: 1, spectre: 1, bastion: 1, seraphim: 1 },
            selected_mech: payload.selected_mech || 'vanguard',
            unlocked_skins: Array.isArray(payload.unlocked_skins) ? payload.unlocked_skins : ['factory'],
            selected_skin: payload.selected_skin || 'factory',
            updated_at: new Date().toISOString()
        };
        const res = await fetch(`${this.url}/rest/v1/omega_saves?on_conflict=user_id`, {
            method: 'POST',
            headers: this._headers(token, { 'Prefer': 'resolution=merge-duplicates,return=representation' }),
            body: JSON.stringify(body)
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.message || 'Cloud save failed.');
        }
        const rows = await res.json();
        return rows && rows[0] ? rows[0] : body;
    }

    async pushLeaderboard(payload) {
        const token = await this._ensureToken();
        if (!token || !this.session) return null;
        const body = {
            user_id: this.session.user.id,
            username: this.session.user.username,
            best_score: Math.max(0, Math.round(payload.best_score || 0)),
            best_wave: Math.max(1, Math.round(payload.best_wave || 1)),
            total_kills: Math.max(0, Math.round(payload.total_kills || 0)),
            mech_name: (payload.mech_name || 'MK-I VANGUARD').slice(0, 32),
            updated_at: new Date().toISOString()
        };
        const res = await fetch(`${this.url}/rest/v1/omega_leaderboard?on_conflict=user_id`, {
            method: 'POST',
            headers: this._headers(token, { 'Prefer': 'resolution=merge-duplicates,return=representation' }),
            body: JSON.stringify(body)
        });
        if (!res.ok) {
            const err = await res.json().catch(() => ({}));
            throw new Error(err.message || 'Leaderboard update failed.');
        }
        const rows = await res.json();
        return rows && rows[0] ? rows[0] : body;
    }

    async fetchLeaderboard(limit = 50) {
        const res = await fetch(
            `${this.url}/rest/v1/omega_leaderboard?select=user_id,username,best_score,best_wave,total_kills,mech_name&order=best_score.desc,best_wave.desc&limit=${limit}`,
            { headers: this._headers(null) }
        );
        if (!res.ok) throw new Error('Failed to load leaderboard.');
        return await res.json();
    }
}

window.OmegaCloud = OmegaCloud;
