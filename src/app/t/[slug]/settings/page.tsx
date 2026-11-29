"use client";

import { useState, useEffect, useRef, ChangeEvent, FormEvent, useCallback } from "react";
import {
    Building2,
    User,
    Upload,
    Trash2,
    Check,
    Save,
    ImageIcon,
    KeyRound,
    Eye,
    EyeOff,
    MapPin,
    Plus,
    Pencil,
    X,
} from "lucide-react";
import { api, apiError } from "@/lib/client/http";
import { useSession } from "@/lib/client/session";
import { DotsLoader } from "@/components/pharma/dots-loader";

interface OrgDetails {
    businessName: string;
    logoUrl: string | null;
    panVatNumber: string;
    vatRegistered: boolean;
    address: string;
    phone: string;
    email: string;
    currencySymbol: string;
}

interface LocationRow {
    id: string;
    name: string;
    code: string | null;
    address: string | null;
    phone: string | null;
    isDefault: boolean;
    isActive: boolean;
    loginEmail: string | null;
}

const emptyLocation = { name: "", code: "", address: "", phone: "", isDefault: false, loginEmail: "", loginPassword: "" };

// A location's own login: signing in with it opens that location only, as a Manager.
interface LoginForm {
    locationId: string;
    locationName: string;
    hasLogin: boolean;
    email: string;
    password: string;
}

export default function SettingsPage() {
    const { session, can, readOnly, reloadSettings } = useSession();
    const authUser = session.user;
    const canManage = can("settings.manage") && !readOnly;
    const [activeTab, setActiveTab] = useState<"org" | "user" | "password" | "locations">("org");

    const [locations, setLocations] = useState<LocationRow[]>([]);
    const [locationForm, setLocationForm] = useState<(typeof emptyLocation & { id?: string }) | null>(null);
    const [locationError, setLocationError] = useState<string | null>(null);
    const [savingLocation, setSavingLocation] = useState(false);
    const [loginForm, setLoginForm] = useState<LoginForm | null>(null);
    const [loginError, setLoginError] = useState<string | null>(null);
    const [savingLogin, setSavingLogin] = useState(false);
    const [showLoginPassword, setShowLoginPassword] = useState(false);

    const [orgForm, setOrgForm] = useState<OrgDetails | null>(null);
    const [logoPreview, setLogoPreview] = useState<string | null>(null); // local preview only, until saved
    const [pendingLogoDataUri, setPendingLogoDataUri] = useState<string | null>(null);
    const [pendingLogoFile, setPendingLogoFile] = useState<File | null>(null);

    const [userForm, setUserForm] = useState({ name: "", email: "" });

    const [passwordForm, setPasswordForm] = useState({
        current: "",
        newPassword: "",
        confirmPassword: "",
    });
    const [showCurrent, setShowCurrent] = useState(false);
    const [showNew, setShowNew] = useState(false);
    const [showConfirm, setShowConfirm] = useState(false);
    const [passwordError, setPasswordError] = useState<string | null>(null);

    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [savingOrg, setSavingOrg] = useState(false);
    const [savingUser, setSavingUser] = useState(false);
    const [savingPassword, setSavingPassword] = useState(false);

    const [toastMessage, setToastMessage] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    function triggerToast(msg: string) {
        setToastMessage(msg);
        setTimeout(() => setToastMessage(null), 3000);
    }


    useEffect(() => {
        async function loadSettings() {
            setLoading(true);
            setLoadError(null);
            try {
                const orgRes = await api.get("/api/settings");
                setOrgForm(toOrgForm(orgRes.data));
            } catch {
                setLoadError("Failed to load organization details.");
            } finally {
                setLoading(false);
            }
        }
        loadSettings();
    }, []);

    const loadLocations = useCallback(async () => {
        try {
            const res = await api.get("/api/locations", { params: { includeInactive: true } });
            setLocations(res.data.items);
        } catch {
            setLocationError("Failed to load locations.");
        }
    }, []);

    useEffect(() => {
        if (activeTab === "locations") loadLocations();
    }, [activeTab, loadLocations]);

    async function handleSaveLocation(e: FormEvent) {
        e.preventDefault();
        if (!locationForm) return;
        setLocationError(null);
        setSavingLocation(true);
        const payload = {
            name: locationForm.name.trim(),
            code: locationForm.code.trim() || null,
            address: locationForm.address.trim() || null,
            phone: locationForm.phone.trim() || null,
            ...(locationForm.isDefault && { isDefault: true }),
            ...(!locationForm.id && {
                login: { email: locationForm.loginEmail.trim(), password: locationForm.loginPassword },
            }),
        };
        try {
            if (locationForm.id) await api.patch(`/api/locations/${locationForm.id}`, payload);
            else await api.post("/api/locations", payload);
            setLocationForm(null);
            await loadLocations();
            triggerToast("Location saved. Switch locations from the sidebar.");
        } catch (err) {
            setLocationError(apiError(err, "Failed to save location."));
        } finally {
            setSavingLocation(false);
        }
    }

    async function handleSaveLogin(e: FormEvent) {
        e.preventDefault();
        if (!loginForm) return;
        setLoginError(null);
        setSavingLogin(true);
        try {
            await api.put(`/api/locations/${loginForm.locationId}/login`, {
                email: loginForm.email.trim(),
                ...(loginForm.password && { password: loginForm.password }),
            });
            setLoginForm(null);
            await loadLocations();
            triggerToast(loginForm.password && loginForm.hasLogin ? "Password changed. The old one no longer works." : "Location login saved.");
        } catch (err) {
            setLoginError(apiError(err, "Failed to save the login."));
        } finally {
            setSavingLogin(false);
        }
    }

    async function toggleLocationActive(loc: LocationRow) {
        setLocationError(null);
        try {
            await api.patch(`/api/locations/${loc.id}`, { isActive: !loc.isActive });
            await loadLocations();
        } catch (err) {
            setLocationError(apiError(err, "Failed to update location."));
        }
    }

    useEffect(() => {
        if (authUser) {
            setUserForm({ name: authUser.name, email: authUser.email });
        }
    }, [authUser]);

    async function handleSaveOrg(e: FormEvent) {
        e.preventDefault();
        if (!orgForm) return;

        setSavingOrg(true);
        try {
            const payload = {
                organization: {
                    name: orgForm.businessName,
                    taxId: orgForm.panVatNumber || null,
                    address: orgForm.address || null,
                    phone: orgForm.phone || null,
                    email: orgForm.email || null,
                },
                settings: { taxRegistered: orgForm.vatRegistered, currencySymbol: orgForm.currencySymbol || "Rs." },
            };
            // Logo is only sent when a new file was actually chosen this session —
            // avoids re-uploading on every unrelated field save.
            if (pendingLogoFile) {
                const fd = new FormData();
                fd.append("file", pendingLogoFile);
                await api.upload("/api/settings/logo", fd);
            }

            const res = await api.patch("/api/settings", payload);
            setOrgForm(toOrgForm(res.data));
            setPendingLogoDataUri(null);
            setPendingLogoFile(null);
            setLogoPreview(null);
            await reloadSettings();
            triggerToast("Organization details updated successfully!");
        } catch (err) {
            triggerToast(apiError(err, "Failed to save organization details."));
        } finally {
            setSavingOrg(false);
        }
    }

    function handleLogoUpload(e: ChangeEvent<HTMLInputElement>) {
        const file = e.target.files?.[0];
        if (!file) return;

        if (!file.type.startsWith("image/")) {
            triggerToast("Please choose a valid image file.");
            return;
        }

        const reader = new FileReader();
        reader.onload = () => {
            const dataUrl = reader.result as string;
            setLogoPreview(dataUrl);
            setPendingLogoDataUri(dataUrl);
            setPendingLogoFile(file);
        };
        reader.readAsDataURL(file);
    }

    function handleRemoveLogoPreview() {

        setLogoPreview(null);
        setPendingLogoDataUri(null);
        setPendingLogoFile(null);
    }

    async function handleSaveUser(e: FormEvent) {
        e.preventDefault();
        setSavingUser(true);
        try {
            await api.patch("/api/users/me", {
                name: userForm.name,
            });
            triggerToast("User details updated successfully!");
        } catch (err) {
            triggerToast(apiError(err, "Failed to save user details."));
        } finally {
            setSavingUser(false);
        }
    }

    async function handleSavePassword(e: FormEvent) {
        e.preventDefault();
        setPasswordError(null);

        if (!passwordForm.current) {
            setPasswordError("Please enter your current password.");
            return;
        }
        if (passwordForm.newPassword.length < 8) {
            setPasswordError("New password must be at least 8 characters long.");
            return;
        }
        if (passwordForm.newPassword !== passwordForm.confirmPassword) {
            setPasswordError("New passwords do not match.");
            return;
        }

        setSavingPassword(true);
        try {
            await api.post("/api/auth/change-password", {
                currentPassword: passwordForm.current,
                newPassword: passwordForm.newPassword,
            });
            setPasswordForm({ current: "", newPassword: "", confirmPassword: "" });
            // This device stays signed in; every other device is signed out.
            triggerToast("Password changed. Other devices were signed out.");
        } catch (err) {
            setPasswordError(apiError(err, "Failed to change password."));
        } finally {
            setSavingPassword(false);
        }
    }

    if (loading) {
        return (
            <div className="py-24 flex items-center justify-center">
                <DotsLoader text="Loading settings..." />
            </div>
        );
    }

    if (loadError || !orgForm) {
        return (
            <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-600">
                {loadError ?? "Failed to load settings."}
            </div>
        );
    }

    const displayedLogo = logoPreview ?? orgForm.logoUrl;

    return (
        <div className="flex flex-col gap-8 pb-12">
            {toastMessage && (
                <div className="fixed bottom-6 right-6 z-50 flex items-center gap-3 rounded-xl bg-slate-900 px-4 py-3 text-white shadow-2xl">
                    <div className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-white">
                        <Check className="h-3.5 w-3.5 stroke-[3]" />
                    </div>
                    <span className="text-sm font-medium">{toastMessage}</span>
                </div>
            )}

            <div className="rounded-xl bg-[#044d73] p-4 sm:px-6 sm:py-5 text-white shadow-sm flex items-center justify-between">
                <div>
                    <h1 className="text-xl sm:text-2xl font-bold tracking-tight">Settings</h1>
                </div>
            </div>

            <div className="flex items-center gap-1 sm:gap-2 border-b border-slate-200 overflow-x-auto no-scrollbar pb-px">
                <button
                    onClick={() => setActiveTab("org")}
                    className={`flex shrink-0 whitespace-nowrap items-center gap-2 border-b-2 px-3.5 sm:px-5 py-2.5 sm:py-3 text-xs sm:text-sm font-semibold transition-all ${activeTab === "org" ? "border-[#044d73] text-[#044d73]" : "border-transparent text-slate-500 hover:text-slate-800"}`}
                >
                    <Building2 className="h-4 w-4" />
                    Organization Details
                </button>
                <button
                    onClick={() => setActiveTab("user")}
                    className={`flex shrink-0 whitespace-nowrap items-center gap-2 border-b-2 px-3.5 sm:px-5 py-2.5 sm:py-3 text-xs sm:text-sm font-semibold transition-all ${activeTab === "user" ? "border-[#044d73] text-[#044d73]" : "border-transparent text-slate-500 hover:text-slate-800"}`}
                >
                    <User className="h-4 w-4" />
                    User Details
                </button>
                <button
                    onClick={() => setActiveTab("password")}
                    className={`flex shrink-0 whitespace-nowrap items-center gap-2 border-b-2 px-3.5 sm:px-5 py-2.5 sm:py-3 text-xs sm:text-sm font-semibold transition-all ${activeTab === "password" ? "border-[#044d73] text-[#044d73]" : "border-transparent text-slate-500 hover:text-slate-800"}`}
                >
                    <KeyRound className="h-4 w-4" />
                    Change Password
                </button>
                <button
                    onClick={() => setActiveTab("locations")}
                    className={`flex shrink-0 whitespace-nowrap items-center gap-2 border-b-2 px-3.5 sm:px-5 py-2.5 sm:py-3 text-xs sm:text-sm font-semibold transition-all ${activeTab === "locations" ? "border-[#044d73] text-[#044d73]" : "border-transparent text-slate-500 hover:text-slate-800"}`}
                >
                    <MapPin className="h-4 w-4" />
                    Locations
                </button>
            </div>

            {/* Organization Details Tab */}
            {activeTab === "org" && (
                <form onSubmit={handleSaveOrg} className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm space-y-5 sm:space-y-6">
                  <fieldset disabled={!canManage} className="contents">
                    <div className="border-b border-slate-100 pb-5 sm:pb-6">
                        <h3 className="text-sm font-bold text-slate-900 mb-1">Organization Logo</h3>

                        <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4 sm:gap-5 mt-3 text-center sm:text-left">
                            <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 border-slate-200 bg-slate-50 shadow-sm">
                                {displayedLogo ? (
                                    <img src={displayedLogo} alt="Logo" className="h-full w-full object-cover" />
                                ) : (
                                    <div className="flex flex-col items-center justify-center text-slate-400">
                                        <ImageIcon className="h-6 w-6 mb-0.5 stroke-1" />
                                        <span className="text-xs font-bold text-[#044d73]">
                                            {orgForm.businessName.charAt(0).toUpperCase()}
                                        </span>
                                    </div>
                                )}
                            </div>

                            <div className="flex flex-wrap items-center gap-3">
                                <input type="file" ref={fileInputRef} onChange={handleLogoUpload} accept="image/*" className="hidden" />
                                <button
                                    type="button"
                                    onClick={() => fileInputRef.current?.click()}
                                    className="flex items-center gap-2 rounded-lg bg-[#044d73] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#033f60] transition-colors"
                                >
                                    <Upload className="h-4 w-4" />
                                    Upload Logo
                                </button>

                                {pendingLogoDataUri && (
                                    <button
                                        type="button"
                                        onClick={handleRemoveLogoPreview}
                                        className="flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50/50 px-3.5 py-2 text-xs font-semibold text-red-600 hover:bg-red-50 transition-colors"
                                    >
                                        <Trash2 className="h-4 w-4" />
                                        Cancel New Logo
                                    </button>
                                )}
                            </div>
                        </div>
                        {pendingLogoDataUri && (
                            <p className="text-[11px] text-amber-600 mt-2">New logo selected — click &quot;Save&quot; below to upload it.</p>
                        )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-xs">
                        <div>
                            <label className="block font-semibold text-slate-700 mb-1.5">Business Name</label>
                            <input
                                type="text" required value={orgForm.businessName}
                                onChange={(e) => setOrgForm({ ...orgForm, businessName: e.target.value })}
                                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#044d73] focus:outline-none focus:ring-1 focus:ring-[#044d73]"
                            />
                        </div>

                        <div>
                            <label className="block font-semibold text-slate-700 mb-1.5">PAN / VAT Number</label>
                            <input
                                type="text" value={orgForm.panVatNumber ?? ""}
                                onChange={(e) => setOrgForm({ ...orgForm, panVatNumber: e.target.value })}
                                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#044d73] focus:outline-none focus:ring-1 focus:ring-[#044d73]"
                            />
                        </div>

                        <div>
                            <label className="block font-semibold text-slate-700 mb-1.5">Phone</label>
                            <input
                                type="text" value={orgForm.phone ?? ""}
                                onChange={(e) => setOrgForm({ ...orgForm, phone: e.target.value })}
                                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#044d73] focus:outline-none focus:ring-1 focus:ring-[#044d73]"
                            />
                        </div>

                        <div>
                            <label className="block font-semibold text-slate-700 mb-1.5">Email</label>
                            <input
                                type="email" value={orgForm.email ?? ""}
                                onChange={(e) => setOrgForm({ ...orgForm, email: e.target.value })}
                                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#044d73] focus:outline-none focus:ring-1 focus:ring-[#044d73]"
                            />
                        </div>

                        <div>
                            <label className="block font-semibold text-slate-700 mb-1.5">Currency Symbol</label>
                            <input
                                type="text" required maxLength={8} value={orgForm.currencySymbol}
                                onChange={(e) => setOrgForm({ ...orgForm, currencySymbol: e.target.value })}
                                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#044d73] focus:outline-none focus:ring-1 focus:ring-[#044d73]"
                            />
                        </div>

                        <div className="flex items-end">
                            <label className="flex items-center gap-2 font-semibold text-slate-700 py-2 cursor-pointer">
                                <input
                                    type="checkbox" checked={orgForm.vatRegistered}
                                    onChange={(e) => setOrgForm({ ...orgForm, vatRegistered: e.target.checked })}
                                    className="h-4 w-4 rounded border-slate-300 accent-[#044d73]"
                                />
                                VAT registered (tick VAT on new sales by default)
                            </label>
                        </div>

                        <div className="sm:col-span-2">
                            <label className="block font-semibold text-slate-700 mb-1.5">Address</label>
                            <input
                                type="text" value={orgForm.address ?? ""}
                                onChange={(e) => setOrgForm({ ...orgForm, address: e.target.value })}
                                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#044d73] focus:outline-none focus:ring-1 focus:ring-[#044d73]"
                            />
                        </div>
                    </div>

                    <div className="flex items-center justify-end pt-4 border-t border-slate-100">
                        <button
                            type="submit"
                            disabled={savingOrg || !canManage}
                            className="flex items-center justify-center gap-2 rounded-lg bg-[#044d73] px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#033f60] transition-colors disabled:opacity-50 w-full sm:w-auto"
                        >
                            <Save className="h-4 w-4" />
                            {savingOrg ? "Saving..." : "Save Organization Details"}
                        </button>
                    </div>
                  </fieldset>
                </form>
            )}

            {/* User Details Tab */}
            {activeTab === "user" && (
                <form onSubmit={handleSaveUser} className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm space-y-5 sm:space-y-6">
                    <div className="border-b border-slate-100 pb-3">
                        <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                            <User className="h-4 w-4 text-[#044d73]" />
                            User Details
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">Update your account name. Your sign-in email stays the same.</p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-xs">
                        <div>
                            <label className="block font-semibold text-slate-700 mb-1.5">Name</label>
                            <input
                                type="text" required value={userForm.name}
                                onChange={(e) => setUserForm({ ...userForm, name: e.target.value })}
                                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#044d73] focus:outline-none focus:ring-1 focus:ring-[#044d73]"
                            />
                        </div>

                        <div>
                            <label className="block font-semibold text-slate-700 mb-1.5">Email</label>
                            <input
                                type="email" required value={userForm.email} readOnly disabled
                                title="Your sign-in email can't be changed here"
                                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#044d73] focus:outline-none focus:ring-1 focus:ring-[#044d73] bg-slate-50 text-slate-500"
                            />
                        </div>
                    </div>

                    <div className="flex items-center justify-end pt-4 border-t border-slate-100">
                        <button
                            type="submit"
                            disabled={savingUser}
                            className="flex items-center justify-center gap-2 rounded-lg bg-[#044d73] px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#033f60] transition-colors disabled:opacity-50 w-full sm:w-auto"
                        >
                            <Save className="h-4 w-4" />
                            {savingUser ? "Saving..." : "Save User Details"}
                        </button>
                    </div>
                </form>
            )}

            {/* Change Password Tab */}
            {activeTab === "password" && (
                <form onSubmit={handleSavePassword} className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm space-y-5 sm:space-y-6">
                    <div className="border-b border-slate-100 pb-3">
                        <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                            <KeyRound className="h-4 w-4 text-[#044d73]" />
                            Change Password
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                            Update your login password to secure your account. You&apos;ll stay signed in here; other devices are signed out.
                        </p>
                    </div>

                    {passwordError && (
                        <div className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-600 font-medium">
                            {passwordError}
                        </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 text-xs">
                        <div className="sm:col-span-2">
                            <label className="block font-semibold text-slate-700 mb-1.5">Current Password</label>
                            <div className="relative">
                                <input
                                    type={showCurrent ? "text" : "password"} required
                                    value={passwordForm.current}
                                    onChange={(e) => setPasswordForm({ ...passwordForm, current: e.target.value })}
                                    placeholder="Enter current password"
                                    className="w-full rounded-lg border border-slate-200 px-3 py-2 pr-10 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#044d73] focus:outline-none focus:ring-1 focus:ring-[#044d73]"
                                />
                                <button type="button" onClick={() => setShowCurrent(!showCurrent)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                                    {showCurrent ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                </button>
                            </div>
                        </div>

                        <div>
                            <label className="block font-semibold text-slate-700 mb-1.5">New Password</label>
                            <div className="relative">
                                <input
                                    type={showNew ? "text" : "password"} required
                                    value={passwordForm.newPassword}
                                    onChange={(e) => setPasswordForm({ ...passwordForm, newPassword: e.target.value })}
                                    placeholder="At least 8 characters"
                                    className="w-full rounded-lg border border-slate-200 px-3 py-2 pr-10 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#044d73] focus:outline-none focus:ring-1 focus:ring-[#044d73]"
                                />
                                <button type="button" onClick={() => setShowNew(!showNew)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                                    {showNew ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                </button>
                            </div>
                        </div>

                        <div>
                            <label className="block font-semibold text-slate-700 mb-1.5">Confirm New Password</label>
                            <div className="relative">
                                <input
                                    type={showConfirm ? "text" : "password"} required
                                    value={passwordForm.confirmPassword}
                                    onChange={(e) => setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })}
                                    placeholder="Re-enter new password"
                                    className="w-full rounded-lg border border-slate-200 px-3 py-2 pr-10 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#044d73] focus:outline-none focus:ring-1 focus:ring-[#044d73]"
                                />
                                <button type="button" onClick={() => setShowConfirm(!showConfirm)} className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600">
                                    {showConfirm ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                </button>
                            </div>
                        </div>
                    </div>

                    <div className="flex items-center justify-end pt-4 border-t border-slate-100">
                        <button
                            type="submit"
                            disabled={savingPassword}
                            className="flex items-center justify-center gap-2 rounded-lg bg-[#044d73] px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#033f60] transition-colors disabled:opacity-50 w-full sm:w-auto"
                        >
                            <Save className="h-4 w-4" />
                            {savingPassword ? "Updating..." : "Update Password"}
                        </button>
                    </div>
                </form>
            )}

            {/* Locations Tab */}
            {activeTab === "locations" && (
                <div className="rounded-xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-3">
                        <div>
                            <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                                <MapPin className="h-4 w-4 text-[#044d73]" />
                                Locations
                            </h3>
                            <p className="text-xs text-slate-500 mt-0.5">
                                Each shop or store room keeps its own stock and its own login. Staff signed in to one location need that location&apos;s login to switch to another.
                            </p>
                        </div>
                        {canManage && session.user.isOwner && (
                            <button
                                type="button"
                                onClick={() => {
                                    setLocationError(null);
                                    setLocationForm({ ...emptyLocation });
                                }}
                                className="flex items-center justify-center gap-2 rounded-lg bg-[#044d73] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#033f60] transition-colors"
                            >
                                <Plus className="h-4 w-4" />
                                Add Location
                            </button>
                        )}
                    </div>

                    {locationError && (
                        <div className="rounded-lg bg-red-50 border border-red-200 px-3.5 py-2.5 text-xs text-red-600 font-medium">
                            {locationError}
                        </div>
                    )}

                    <div className="divide-y divide-slate-100 rounded-lg border border-slate-200">
                        {locations.length === 0 && (
                            <div className="py-10">
                                <DotsLoader text="Loading locations..." />
                            </div>
                        )}
                        {locations.map((loc) => (
                            <div key={loc.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3">
                                <div className="min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <span className="text-sm font-bold text-slate-800">{loc.name}</span>
                                        {loc.code && <span className="text-[11px] text-slate-400">{loc.code}</span>}
                                        {loc.isDefault && (
                                            <span className="rounded-full bg-[#044d73]/10 px-2 py-0.5 text-[10px] font-bold uppercase text-[#044d73]">Default</span>
                                        )}
                                        {!loc.isActive && (
                                            <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold uppercase text-red-600">Inactive</span>
                                        )}
                                    </div>
                                    <p className="text-xs text-slate-500 mt-0.5 truncate">
                                        {[loc.address, loc.phone].filter(Boolean).join(" · ") || "—"}
                                    </p>
                                    <p className="text-xs mt-0.5 flex items-center gap-1">
                                        <KeyRound className="h-3 w-3 text-slate-400" />
                                        {loc.loginEmail ? (
                                            <span className="text-slate-600">Login: <span className="font-semibold">{loc.loginEmail}</span></span>
                                        ) : (
                                            <span className="text-amber-600 font-medium">No login yet</span>
                                        )}
                                    </p>
                                </div>
                                {canManage && session.user.isOwner && (
                                    <div className="flex items-center gap-2">
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setLocationError(null);
                                                setLocationForm({
                                                    id: loc.id,
                                                    name: loc.name,
                                                    code: loc.code ?? "",
                                                    address: loc.address ?? "",
                                                    phone: loc.phone ?? "",
                                                    isDefault: loc.isDefault,
                                                    loginEmail: "",
                                                    loginPassword: "",
                                                });
                                            }}
                                            className="flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors"
                                        >
                                            <Pencil className="h-3.5 w-3.5" />
                                            Edit
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => {
                                                setLoginError(null);
                                                setShowLoginPassword(false);
                                                setLoginForm({ locationId: loc.id, locationName: loc.name, hasLogin: !!loc.loginEmail, email: loc.loginEmail ?? "", password: "" });
                                            }}
                                            className="flex items-center gap-1.5 rounded-md border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 transition-colors"
                                        >
                                            <KeyRound className="h-3.5 w-3.5" />
                                            {loc.loginEmail ? "Login" : "Set login"}
                                        </button>
                                        {!loc.isDefault && (
                                            <button
                                                type="button"
                                                onClick={() => toggleLocationActive(loc)}
                                                className={`rounded-md border px-3 py-1.5 text-xs font-medium transition-colors ${loc.isActive ? "border-red-100 text-red-600 bg-red-50/30 hover:bg-red-50" : "border-emerald-100 text-emerald-700 bg-emerald-50/40 hover:bg-emerald-50"}`}
                                            >
                                                {loc.isActive ? "Deactivate" : "Activate"}
                                            </button>
                                        )}
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                </div>
            )}

            {loginForm && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
                    <form onSubmit={handleSaveLogin} className="w-full max-w-md rounded-xl bg-white shadow-2xl">
                        <div className="flex items-center justify-between rounded-t-xl bg-[#044d73] px-5 py-3.5 text-white">
                            <h3 className="text-sm font-bold">{loginForm.hasLogin ? "Login" : "Set login"} · {loginForm.locationName}</h3>
                            <button type="button" onClick={() => setLoginForm(null)} className="rounded-md p-1 hover:bg-white/10">
                                <X className="h-4 w-4" />
                            </button>
                        </div>
                        <div className="space-y-4 p-5 text-xs">
                            <p className="text-slate-500">Signing in with this opens <span className="font-semibold text-slate-700">{loginForm.locationName}</span> only, as a Manager.</p>
                            <div>
                                <label className="block font-semibold text-slate-700 mb-1.5">Login email</label>
                                <input
                                    type="email" required autoComplete="off" value={loginForm.email}
                                    onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
                                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#044d73] focus:outline-none focus:ring-1 focus:ring-[#044d73]"
                                />
                            </div>
                            <div>
                                <label className="block font-semibold text-slate-700 mb-1.5">{loginForm.hasLogin ? "New password" : "Password"}</label>
                                <div className="relative">
                                    <input
                                        type={showLoginPassword ? "text" : "password"} required={!loginForm.hasLogin} minLength={8} autoComplete="new-password" value={loginForm.password}
                                        onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                                        placeholder={loginForm.hasLogin ? "Leave blank to keep the current password" : ""}
                                        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#044d73] focus:outline-none focus:ring-1 focus:ring-[#044d73] pr-9"
                                    />
                                    <button type="button" onClick={() => setShowLoginPassword((v) => !v)} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600" aria-label="Show password">
                                        {showLoginPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                    </button>
                                </div>
                                <p className="text-[11px] text-slate-400 mt-1">
                                    {loginForm.hasLogin ? "A new password signs this login out on every device." : "8+ characters with letters and numbers"}
                                </p>
                            </div>
                            {loginError && (
                                <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-red-600 font-medium">{loginError}</div>
                            )}
                        </div>
                        <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3.5">
                            <button type="button" onClick={() => setLoginForm(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50">
                                Cancel
                            </button>
                            <button type="submit" disabled={savingLogin} className="flex items-center gap-2 rounded-lg bg-[#044d73] px-4 py-2 text-xs font-semibold text-white hover:bg-[#033f60] disabled:opacity-50">
                                <Save className="h-4 w-4" />
                                {savingLogin ? "Saving..." : "Save Login"}
                            </button>
                        </div>
                    </form>
                </div>
            )}

            {locationForm && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
                    <form onSubmit={handleSaveLocation} className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-xl bg-white shadow-2xl">
                        <div className="flex items-center justify-between rounded-t-xl bg-[#044d73] px-5 py-3.5 text-white">
                            <h3 className="text-sm font-bold">{locationForm.id ? "Edit Location" : "Add Location"}</h3>
                            <button type="button" onClick={() => setLocationForm(null)} className="rounded-md p-1 hover:bg-white/10">
                                <X className="h-4 w-4" />
                            </button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-5 text-xs">
                            <div className="sm:col-span-2">
                                <label className="block font-semibold text-slate-700 mb-1.5">Name</label>
                                <input
                                    type="text" required value={locationForm.name}
                                    onChange={(e) => setLocationForm({ ...locationForm, name: e.target.value })}
                                    placeholder="e.g. New Road Branch"
                                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#044d73] focus:outline-none focus:ring-1 focus:ring-[#044d73]"
                                />
                            </div>
                            <div>
                                <label className="block font-semibold text-slate-700 mb-1.5">Code</label>
                                <input
                                    type="text" maxLength={30} value={locationForm.code}
                                    onChange={(e) => setLocationForm({ ...locationForm, code: e.target.value })}
                                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#044d73] focus:outline-none focus:ring-1 focus:ring-[#044d73]"
                                />
                            </div>
                            <div>
                                <label className="block font-semibold text-slate-700 mb-1.5">Phone</label>
                                <input
                                    type="text" value={locationForm.phone}
                                    onChange={(e) => setLocationForm({ ...locationForm, phone: e.target.value })}
                                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#044d73] focus:outline-none focus:ring-1 focus:ring-[#044d73]"
                                />
                            </div>
                            <div className="sm:col-span-2">
                                <label className="block font-semibold text-slate-700 mb-1.5">Address</label>
                                <input
                                    type="text" value={locationForm.address}
                                    onChange={(e) => setLocationForm({ ...locationForm, address: e.target.value })}
                                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#044d73] focus:outline-none focus:ring-1 focus:ring-[#044d73]"
                                />
                            </div>
                            <label className="sm:col-span-2 flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                                <input
                                    type="checkbox" checked={locationForm.isDefault}
                                    onChange={(e) => setLocationForm({ ...locationForm, isDefault: e.target.checked })}
                                    className="h-4 w-4 rounded border-slate-300 accent-[#044d73]"
                                />
                                Default location
                            </label>
                            {!locationForm.id && (
                                <div className="sm:col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-4 rounded-lg border border-slate-200 bg-slate-50/60 p-3.5">
                                    <div className="sm:col-span-2">
                                        <p className="font-bold text-slate-800 flex items-center gap-1.5"><KeyRound className="h-3.5 w-3.5 text-[#044d73]" /> Location login</p>
                                        <p className="text-[11px] text-slate-500 mt-0.5">Staff at this location sign in with this. It opens this location only.</p>
                                    </div>
                                    <div className="sm:col-span-2">
                                        <label className="block font-semibold text-slate-700 mb-1.5">Login email</label>
                                        <input
                                            type="email" required autoComplete="off" value={locationForm.loginEmail}
                                            onChange={(e) => setLocationForm({ ...locationForm, loginEmail: e.target.value })}
                                            placeholder="e.g. newroad@yourshop.com"
                                            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#044d73] focus:outline-none focus:ring-1 focus:ring-[#044d73]"
                                        />
                                    </div>
                                    <div className="sm:col-span-2">
                                        <label className="block font-semibold text-slate-700 mb-1.5">Password</label>
                                        <div className="relative">
                                            <input
                                                type={showLoginPassword ? "text" : "password"} required minLength={8} autoComplete="new-password" value={locationForm.loginPassword}
                                                onChange={(e) => setLocationForm({ ...locationForm, loginPassword: e.target.value })}
                                                className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-800 placeholder:text-slate-400 focus:border-[#044d73] focus:outline-none focus:ring-1 focus:ring-[#044d73] pr-9"
                                            />
                                            <button type="button" onClick={() => setShowLoginPassword((v) => !v)} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600" aria-label="Show password">
                                                {showLoginPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                            </button>
                                        </div>
                                        <p className="text-[11px] text-slate-400 mt-1">8+ characters with letters and numbers</p>
                                    </div>
                                </div>
                            )}
                            {locationError && (
                                <div className="sm:col-span-2 rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-red-600 font-medium">{locationError}</div>
                            )}
                        </div>
                        <div className="flex justify-end gap-2 border-t border-slate-100 px-5 py-3.5">
                            <button type="button" onClick={() => setLocationForm(null)} className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-50">
                                Cancel
                            </button>
                            <button type="submit" disabled={savingLocation} className="flex items-center gap-2 rounded-lg bg-[#044d73] px-4 py-2 text-xs font-semibold text-white hover:bg-[#033f60] disabled:opacity-50">
                                <Save className="h-4 w-4" />
                                {savingLocation ? "Saving..." : "Save Location"}
                            </button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
}

function toOrgForm(data: { organization: { name: string; logoUrl: string | null; taxId: string | null; address: string | null; phone: string | null; email: string | null }; settings: { taxRegistered: boolean; currencySymbol: string } }): OrgDetails {
    const o = data.organization;
    return {
        businessName: o.name,
        logoUrl: o.logoUrl,
        panVatNumber: o.taxId ?? "",
        vatRegistered: data.settings.taxRegistered,
        address: o.address ?? "",
        phone: o.phone ?? "",
        email: o.email ?? "",
        currencySymbol: data.settings.currencySymbol,
    };
}