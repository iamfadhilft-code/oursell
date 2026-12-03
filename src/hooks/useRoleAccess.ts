'use client';
import { useBrandAuthStore } from '@/store/useBrandAuthStore';
import { usePosStore } from '@/store/usePosStore';
import { StaffPermission } from '@/types/pos';

export function useRoleAccess() {
  const {
    isAuthenticated,
    currentRole,
    currentAccount,
    currentBrand,
    permissions = [],
    hasPermission,
    switchToRole,
  } = useBrandAuthStore();
  const { activeCashier, brandName, activeBrandId } = usePosStore();

  // A user is Admin ONLY if currentRole is STORE_ADMIN or SUPER_ADMIN, or activeCashier.role is ADMIN (and currentRole is not STORE_STAFF)
  const isExplicitAdmin = currentRole === 'STORE_ADMIN' || currentRole === 'SUPER_ADMIN';
  const isExplicitStaff = currentRole === 'STORE_STAFF';

  // Strict role evaluation: Default to Staff mode for security so staff cannot add or delete anything
  const isAdmin = isExplicitAdmin || (!isExplicitStaff && activeCashier.role === 'ADMIN');
  const isStaff = !isAdmin;

  const roleName = isAdmin ? 'Store Administrator' : 'Store Staff / Cashier';
  const roleBadge = isAdmin ? 'STORE_ADMIN' : 'STORE_STAFF';

  const checkPerm = (perm: StaffPermission): boolean => {
    if (isAdmin) return true;
    const permList = Array.isArray(permissions) ? permissions : [];
    if (permList.includes('all')) return true;
    if (permList.includes(perm)) return true;
    return typeof hasPermission === 'function' ? hasPermission(perm) : false;
  };

  return {
    isAuthenticated,
    isAdmin,
    isStaff,
    currentRole: isAdmin ? 'STORE_ADMIN' : 'STORE_STAFF',
    roleName,
    roleBadge,
    currentAccount,
    currentBrand,
    activeCashier,
    brandName,
    activeBrandId,
    permissions,
    hasPermission: checkPerm,
    switchToRole,

    // Master entity permissions + Granular staff permissions
    canViewDashboard: isAdmin || checkPerm('view_dashboard'),
    canManageSuppliers: isAdmin || checkPerm('supplier_manage'),
    canManageCategories: isAdmin || checkPerm('manage_categories') || checkPerm('manage_inventory'),
    canAddProduct: isAdmin || checkPerm('manage_inventory') || checkPerm('inventory_edit') || checkPerm('manage_barcode_products'),
    canEditProduct: isAdmin || checkPerm('manage_inventory') || checkPerm('inventory_edit'),
    canDeleteProduct: isAdmin || checkPerm('manage_inventory'),
    canAdjustStock: isAdmin || checkPerm('manage_inventory') || checkPerm('inventory_edit'),
    canManageStaff: isAdmin || checkPerm('staff_manage'),
    canManageSettings: isAdmin || checkPerm('settings_manage'),
    canManageCustomers: isAdmin || checkPerm('customer_manage'),
    canAddCustomer: isAdmin || checkPerm('customer_manage'),
    canDeleteCustomer: isAdmin,
    canManageExpenses: isAdmin || checkPerm('manage_expenses'),
    canAddExpense: isAdmin || checkPerm('manage_expenses'),
    canDeleteExpense: isAdmin,
    canDeleteOrders: false,
    canAddSuppliers: isAdmin || checkPerm('supplier_manage'),
    canDeleteSuppliers: isAdmin,
    canCreatePO: isAdmin || checkPerm('manage_purchases') || checkPerm('supplier_manage'),
    canDeletePO: isAdmin,
    canViewReports: isAdmin || checkPerm('view_reports'),
    canViewNotifications: isAdmin || checkPerm('view_notifications'),

    // New Ecosystem 12 granular permissions
    canViewOrders: isAdmin || checkPerm('view_orders') || checkPerm('manage_orders') || checkPerm('pos_billing'),
    canManageOrders: isAdmin || checkPerm('manage_orders'),
    canViewPayOrder: isAdmin || checkPerm('view_pay_order') || checkPerm('process_payments') || checkPerm('pos_billing'),
    canProcessPayments: isAdmin || checkPerm('process_payments') || checkPerm('pos_billing'),
    canCompleteOrders: isAdmin || checkPerm('complete_orders') || checkPerm('manage_orders'),
    canViewOrderHistory: isAdmin || checkPerm('view_order_history') || checkPerm('view_orders'),
    canManageTables: isAdmin || checkPerm('manage_tables'),
    canGenerateTableQr: isAdmin || checkPerm('generate_table_qr') || checkPerm('manage_tables'),
    canManageStoreCustomization: isAdmin || checkPerm('manage_store_customization'),
    canManageBarcodeProducts: isAdmin || checkPerm('manage_barcode_products') || checkPerm('manage_inventory') || checkPerm('inventory_edit'),
    canManageInventory: isAdmin || checkPerm('manage_inventory') || checkPerm('inventory_edit'),
    canUseOrderAlarm: isAdmin || checkPerm('use_order_alarm'),

    // Operational staff duties
    canProcessSales: true,
    canOpenCloseShifts: true,
    canReceiveGoods: true,
    canCollectKhata: true,
    canPrintBarcodes: true,
    canLookupInventory: true,
    canLookupCustomers: true,
  };
}
