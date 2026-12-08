import { createContext, useContext, useState, ReactNode, useEffect, useRef } from 'react';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { createId, isUuid, getActiveShopIdSync, subscribeToActiveShop, reportPersistenceError } from '@/services/salonDataService';
import { useAuth } from '@/contexts/AuthContext-Loginpage';
import { readAllRows } from '@/services/paginatedRead';
import { saveStaffCredit } from '@/services/staffCredit';
export interface StaffCreditTransaction {
    id: string;
    type: 'grant' | 'settle' | 'remove';
    amount: number;
    balanceAfter: number;
    date: string;
    notes?: string;
    paymentMode?: 'cash' | 'salary_deduction' | 'upi' | 'bank_transfer' | 'other';
    recordedBy?: string;
}
export type StaffType = 'ADMIN_STAFF' | 'MANAGER_STAFF' | 'REGULAR_STAFF';
export interface Employee {
    id: string;
    name: string;
    role: string;
    photo: string;
    available: boolean;
    specialties?: string[];
    rating?: number;
    nextAvailable?: string;
    workingHours?: {
        start: string;
        end: string;
    };
    shopId?: string;
    email?: string;
    phone?: string;
    userName?: string;
    password?: string;
    credits?: number;
    creditHistory?: StaffCreditTransaction[];
    staffType?: StaffType;
    profileUserId?: string;
    creditRevision?: number;
}
interface StaffRow {
    id: string;
    name: string;
    role: string;
    photo?: string;
    available: boolean;
    specialties?: string[];
    rating?: number | string;
    next_available?: string;
    working_start?: string;
    working_end?: string;
    shop_id?: string | number;
    email?: string;
    phone_number?: string;
    user_name?: string;
    credits?: number | string;
    credit_revision?: number;
    profile_user_id?: string;
    credit_history?: StaffCreditTransaction[];
    staff_type?: StaffType;
}
interface StaffContextType {
    employees: Employee[];
    availableStaffCount: number;
    updateEmployee: (id: string, updates: Partial<Employee>) => Promise<void>;
    removeEmployee: (id: string) => Promise<void>;
    addEmployee: (employee: Omit<Employee, 'id'>) => Promise<Employee>;
    addStaffCredit: (staffId: string, amount: number, details?: {
        notes?: string;
        paymentMode?: StaffCreditTransaction['paymentMode'];
        date?: string;
        recordedBy?: string;
    }) => Promise<void>;
    settleStaffCredit: (staffId: string, amount: number, details?: {
        notes?: string;
        paymentMode?: StaffCreditTransaction['paymentMode'];
        date?: string;
        recordedBy?: string;
    }) => Promise<void>;
    removeStaffCredit: (staffId: string, details?: {
        reason?: string;
        recordedBy?: string;
    }) => Promise<void>;
}
const StaffContext = createContext<StaffContextType | undefined>(undefined);
export function StaffProvider({ children }: {
    children: ReactNode;
}) {
    const { user } = useAuth();
    const [employees, setEmployees] = useState<Employee[]>([]);
    const [activeShopId, setActiveShopIdState] = useState(getActiveShopIdSync);
    const scope = useRef(activeShopId);
    scope.current = activeShopId;
    const generation = useRef(0);
    const fields = 'id,shop_id,name,role,photo,available,specialties,rating,next_available,working_start,working_end,email,phone_number,user_name,credits,credit_history,staff_type,profile_user_id,credit_revision';
    const map = (r: StaffRow): Employee => ({
        id: r.id, shopId: String(r.shop_id), name: r.name, role: r.role, photo: r.photo || '', available: r.available, specialties: r.specialties || [], rating: Number(r.rating || 0), nextAvailable: r.next_available, workingHours: {
            start: (r.working_start || '09:00').slice(0, 5), end: (r.working_end || '18:00').slice(0, 5)
        }, email: r.email, phone: r.phone_number, userName: r.user_name, credits: Number(r.credits || 0), creditHistory: r.credit_history || [], staffType: r.staff_type || 'REGULAR_STAFF', profileUserId: r.profile_user_id, creditRevision: Number(r.credit_revision || 0)
    });
    const commit = (row: StaffRow) => {
        if (Number(row.shop_id) !== scope.current)
            return;
        generation.current++;
        setEmployees(prev => [...prev.filter(e => e.id !== row.id), map(row)]);
    };
    const requireDatabase = () => {
        if (!isSupabaseConfigured)
            throw new Error('Staff records require a database connection.');
    };
    useEffect(() => subscribeToActiveShop(setActiveShopIdState), []);
    useEffect(() => {
        let active = true;
        setEmployees([]);
        const refresh = async () => {
            const request = ++generation.current;
            try {
                requireDatabase();
                const { data, error } = user?.role==='ADMIN'||user?.role==='MANAGER' ? await readAllRows<StaffRow>(supabase.from('staff_members').select(fields, {
                    count: 'exact'
                }).eq('shop_id', activeShopId).order('id')) : await supabase.rpc('get_public_staff_directory',{p_shop_id:activeShopId});
                let rows:StaffRow[]=data||[];
                if(user?.role==='STAFF') {const own=await supabase.from('staff_members').select(fields).eq('profile_user_id',user.authUserId).eq('shop_id',activeShopId).maybeSingle();if(own.error)throw own.error;if(own.data)rows=[...rows.filter(r=>r.id!==own.data.id),own.data];}
                if (error)
                    throw error;
                if (active && scope.current === activeShopId && request === generation.current)
                    setEmployees(rows.map(map));
            }
            catch (error) {
                if (active && request === generation.current) {
                    setEmployees([]);
                    reportPersistenceError('staff.load', error);
                }
            }
        };
        void refresh();
        const channel = isSupabaseConfigured ? supabase.channel('staff-records-' + activeShopId).on('postgres_changes', {
            event: '*', schema: 'public', table: user?.role==='ADMIN'||user?.role==='MANAGER'?'staff_members':'staff_directory', filter: 'shop_id=eq.' + activeShopId
        }, refresh).subscribe(status=>{if(status==='SUBSCRIBED')void refresh();}) : null;
        // A row becoming private can no longer deliver a public realtime event.
        // Recheck availability on focus and periodically while the page is open.
        const resync=()=>{if(document.visibilityState!=='hidden')void refresh();};
        window.addEventListener('focus',resync);
        window.addEventListener('online',resync);
        const availabilityPoll=setInterval(resync,30000);
        return () => {
            active = false;
            generation.current++;
            clearInterval(availabilityPoll);
            window.removeEventListener('focus',resync);
            window.removeEventListener('online',resync);
            if (channel)
                void supabase.removeChannel(channel);
        };
    }, [activeShopId,user?.authUserId,user?.role]);
    const payload = (e: Partial<Employee>) => {
        const row: Record<string, unknown> = {
            updated_at: new Date().toISOString()
        };
        for (const [key, column] of [['name', 'name'], ['role', 'role'], ['photo', 'photo'], ['available', 'available'], ['specialties', 'specialties'], ['rating', 'rating'], ['nextAvailable', 'next_available'], ['email', 'email'], ['phone', 'phone_number'], ['userName', 'user_name'], ['staffType', 'staff_type']] as const)
            if (e[key] !== undefined)
                row[column] = e[key];
        if (e.workingHours) {
            row.working_start = e.workingHours.start;
            row.working_end = e.workingHours.end;
        }
        if (user?.role !== 'ADMIN')
            delete row.staff_type;
        return row;
    };
    const updateEmployee = async (id: string, updates: Partial<Employee>) => {
        requireDatabase();
        if (!isUuid(id))
            throw new Error('Select a saved staff member.');
        if (updates.password)
            throw new Error('Use verified account password settings.');
        if (updates.credits !== undefined || updates.creditHistory !== undefined)
            throw new Error('Use the staff credit operation.');
        if (updates.shopId !== undefined && Number(updates.shopId) !== activeShopId)
            throw new Error('Staff cannot be moved through a profile edit.');
        const { data, error } = await supabase.from('staff_members').update(payload(updates)).eq('id', id).eq('shop_id', activeShopId).select(fields).single();
        if (error)
            throw new Error(error.message);
        if (!data)
            throw new Error('Staff update was not confirmed.');
        commit(data);
    };
    const removeEmployee = async (id: string) => {
        requireDatabase();
        if (!isUuid(id))
            throw new Error('Select a saved staff member.');
        const { data, error } = await supabase.from('staff_members').delete().eq('id', id).eq('shop_id', activeShopId).select('id').single();
        if (error)
            throw new Error(error.message);
        if (!data)
            throw new Error('Staff deletion was not confirmed.');
        if (scope.current === activeShopId) {
            generation.current++;
            setEmployees(prev => prev.filter(e => e.id !== id));
        }
    };
    const addEmployee = async (employee: Omit<Employee, 'id'>) => {
        requireDatabase();
        if (employee.shopId && Number(employee.shopId) !== activeShopId)
            throw new Error('Select the staff branch first.');
        if (employee.credits || employee.creditHistory?.length)
            throw new Error('Record opening credit through the credit operation.');
        const { data, error } = await supabase.from('staff_members').insert({
            ...payload(employee), id: createId(), shop_id: activeShopId, credits: 0, credit_history: [], staff_type: user?.role === 'ADMIN' ? (employee.staffType || 'REGULAR_STAFF') : 'REGULAR_STAFF'
        }).select(fields).single();
        if (error)
            throw new Error(error.message);
        if (!data)
            throw new Error('Staff creation was not confirmed.');
        commit(data);
        return map(data);
    };
    const credit = async (id: string, action: 'grant' | 'settle' | 'remove', amount: number, details: Record<string, unknown> = {}) => {
        requireDatabase();
        const employee = employees.find(e => e.id === id && Number(e.shopId) === activeShopId);
        if (!employee)
            throw new Error('Reload the saved staff record first.');
        const row = await saveStaffCredit({
            actor: user?.authUserId || '', staffId: id, shopId: activeShopId, action, amount, revision: employee.creditRevision || 0, details
        });
        if (typeof row.name !== 'string' || typeof row.role !== 'string' || typeof row.available !== 'boolean')
            throw new Error('Staff confirmation was incomplete. Reload the staff record.');
        commit(row as unknown as StaffRow);
    };
    return <StaffContext.Provider value={{
        employees: employees.filter(e => Number(e.shopId) === activeShopId), availableStaffCount: employees.filter(e => Number(e.shopId) === activeShopId && e.available).length, updateEmployee, removeEmployee, addEmployee, addStaffCredit: (id, amount, details) => credit(id, 'grant', amount, details), settleStaffCredit: (id, amount, details) => credit(id, 'settle', amount, details), removeStaffCredit: (id, details) => credit(id, 'remove', 0, details)
    }}>{children}</StaffContext.Provider>;
}
export function useStaff() {
    const context = useContext(StaffContext);
    if (context === undefined) {
        throw new Error('useStaff must be used within a StaffProvider');
    }
    return context;
}
