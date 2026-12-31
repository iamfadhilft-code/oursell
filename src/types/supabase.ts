export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      barcode_print_batches: {
        Row: {
          batch_name: string
          business_id: string
          created_at: string
          estimated_pages: number
          export_type: string
          format_type: string
          generated_by_name: string | null
          generated_by_staff_id: string | null
          id: string
          items_snapshot: Json
          paper_dimensions: string
          settings: Json
          status: string
          template_id: string | null
          template_name: string | null
          total_labels: number
          total_products: number
        }
        Insert: {
          batch_name: string
          business_id: string
          created_at?: string
          estimated_pages?: number
          export_type: string
          format_type: string
          generated_by_name?: string | null
          generated_by_staff_id?: string | null
          id?: string
          items_snapshot?: Json
          paper_dimensions: string
          settings?: Json
          status?: string
          template_id?: string | null
          template_name?: string | null
          total_labels: number
          total_products?: number
        }
        Update: {
          batch_name?: string
          business_id?: string
          created_at?: string
          estimated_pages?: number
          export_type?: string
          format_type?: string
          generated_by_name?: string | null
          generated_by_staff_id?: string | null
          id?: string
          items_snapshot?: Json
          paper_dimensions?: string
          settings?: Json
          status?: string
          template_id?: string | null
          template_name?: string | null
          total_labels?: number
          total_products?: number
        }
        Relationships: [
          {
            foreignKeyName: "barcode_print_batches_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "barcode_print_batches_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "barcode_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      barcode_templates: {
        Row: {
          business_id: string
          config: Json
          created_at: string
          created_by_name: string | null
          created_by_staff_id: string | null
          description: string | null
          format_type: string
          id: string
          is_default: boolean
          is_system: boolean
          name: string
          updated_at: string
        }
        Insert: {
          business_id: string
          config?: Json
          created_at?: string
          created_by_name?: string | null
          created_by_staff_id?: string | null
          description?: string | null
          format_type: string
          id?: string
          is_default?: boolean
          is_system?: boolean
          name: string
          updated_at?: string
        }
        Update: {
          business_id?: string
          config?: Json
          created_at?: string
          created_by_name?: string | null
          created_by_staff_id?: string | null
          description?: string | null
          format_type?: string
          id?: string
          is_default?: boolean
          is_system?: boolean
          name?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "barcode_templates_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      barcode_print_logs: {
        Row: {
          barcode_value: string
          batch_id: string | null
          business_id: string
          dimensions_label: string | null
          export_type: string | null
          id: string
          label_count: number
          label_size: string
          paper_format: string | null
          printed_at: string
          printed_by: string | null
          product_id: string | null
          product_name: string
          user_name: string | null
        }
        ComputedFields: never
        Insert: {
          barcode_value: string
          batch_id?: string | null
          business_id: string
          dimensions_label?: string | null
          export_type?: string | null
          id?: string
          label_count?: number
          label_size?: string
          paper_format?: string | null
          printed_at?: string
          printed_by?: string | null
          product_id?: string | null
          product_name: string
          user_name?: string | null
        }
        Update: {
          barcode_value?: string
          batch_id?: string | null
          business_id?: string
          dimensions_label?: string | null
          export_type?: string | null
          id?: string
          label_count?: number
          label_size?: string
          paper_format?: string | null
          printed_at?: string
          printed_by?: string | null
          product_id?: string | null
          product_name?: string
          user_name?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "barcode_print_logs_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "barcode_print_logs_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      barcode_records: {
        Row: {
          barcode_type: string
          barcode_value: string
          business_id: string
          created_at: string | null
          id: string
          label_size: string | null
          product_id: string | null
          product_name: string
          product_sku: string
          selling_price: number
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          barcode_type: string
          barcode_value: string
          business_id: string
          created_at?: string | null
          id?: string
          label_size?: string | null
          product_id?: string | null
          product_name: string
          product_sku: string
          selling_price?: number
          updated_at?: string | null
        }
        Update: {
          barcode_type?: string
          barcode_value?: string
          business_id?: string
          created_at?: string | null
          id?: string
          label_size?: string | null
          product_id?: string | null
          product_name?: string
          product_sku?: string
          selling_price?: number
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "barcode_records_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "barcode_records_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      brand_applications: {
        Row: {
          applied_at: string | null
          assigned_business_id: string | null
          brand_name: string
          business_address: string | null
          business_category: string | null
          email: string
          gstin: string | null
          id: string
          legal_name: string | null
          notes: string | null
          outlet_count: number | null
          owner_name: string
          phone: string | null
          rejection_reason: string | null
          requested_username: string
          reviewed_at: string | null
          reviewed_by: string | null
          status: string | null
          terminal_count: number | null
        }
        ComputedFields: never
        Insert: {
          applied_at?: string | null
          assigned_business_id?: string | null
          brand_name: string
          business_address?: string | null
          business_category?: string | null
          email: string
          gstin?: string | null
          id?: string
          legal_name?: string | null
          notes?: string | null
          outlet_count?: number | null
          owner_name: string
          phone?: string | null
          rejection_reason?: string | null
          requested_username: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string | null
          terminal_count?: number | null
        }
        Update: {
          applied_at?: string | null
          assigned_business_id?: string | null
          brand_name?: string
          business_address?: string | null
          business_category?: string | null
          email?: string
          gstin?: string | null
          id?: string
          legal_name?: string | null
          notes?: string | null
          outlet_count?: number | null
          owner_name?: string
          phone?: string | null
          rejection_reason?: string | null
          requested_username?: string
          reviewed_at?: string | null
          reviewed_by?: string | null
          status?: string | null
          terminal_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "brand_applications_assigned_business_id_fkey"
            columns: ["assigned_business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      businesses: {
        Row: {
          address: string | null
          business_category: string | null
          contact_email: string
          contact_phone: string | null
          cover_image_url: string | null
          created_at: string | null
          currency: string | null
          gstin: string | null
          id: string
          is_active: boolean | null
          is_public: boolean
          legal_name: string | null
          logo_url: string | null
          name: string
          outlet_count: number | null
          owner_name: string
          public_qr_token: string | null
          registration_status: string | null
          short_description: string | null
          slug: string
          store_type: string | null
          tax_rate_default: number | null
          terminal_count: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          business_category?: string | null
          contact_email: string
          contact_phone?: string | null
          cover_image_url?: string | null
          created_at?: string | null
          currency?: string | null
          gstin?: string | null
          id?: string
          is_active?: boolean | null
          is_public?: boolean
          legal_name?: string | null
          logo_url?: string | null
          name: string
          outlet_count?: number | null
          owner_name: string
          public_qr_token?: string | null
          registration_status?: string | null
          short_description?: string | null
          slug: string
          store_type?: string | null
          tax_rate_default?: number | null
          terminal_count?: number | null
          updated_at?: string | null
        }
        Update: {
          address?: string | null
          business_category?: string | null
          contact_email?: string
          contact_phone?: string | null
          cover_image_url?: string | null
          created_at?: string | null
          currency?: string | null
          gstin?: string | null
          id?: string
          is_active?: boolean | null
          is_public?: boolean
          legal_name?: string | null
          logo_url?: string | null
          name?: string
          outlet_count?: number | null
          owner_name?: string
          public_qr_token?: string | null
          registration_status?: string | null
          short_description?: string | null
          slug?: string
          store_type?: string | null
          tax_rate_default?: number | null
          terminal_count?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
      categories: {
        Row: {
          business_id: string
          created_at: string | null
          description: string | null
          id: string
          name: string
        }
        ComputedFields: never
        Insert: {
          business_id: string
          created_at?: string | null
          description?: string | null
          id?: string
          name: string
        }
        Update: {
          business_id?: string
          created_at?: string | null
          description?: string | null
          id?: string
          name?: string
        }
        Relationships: [
          {
            foreignKeyName: "categories_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_credit_ledger: {
        Row: {
          amount: number
          balance_after: number
          business_id: string
          created_at: string | null
          customer_id: string
          id: string
          notes: string | null
          order_id: string | null
          payment_mode: string | null
          type: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          balance_after?: number
          business_id: string
          created_at?: string | null
          customer_id: string
          id?: string
          notes?: string | null
          order_id?: string | null
          payment_mode?: string | null
          type: string
        }
        Update: {
          amount?: number
          balance_after?: number
          business_id?: string
          created_at?: string | null
          customer_id?: string
          id?: string
          notes?: string | null
          order_id?: string | null
          payment_mode?: string | null
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "customer_credit_ledger_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_credit_ledger_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_credit_ledger_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_order_items: {
        Row: {
          added_by: string | null
          barcode: string | null
          business_id: string
          created_at: string | null
          discount: number
          id: string
          line_total: number
          order_id: string
          product_id: string | null
          product_image: string | null
          product_title: string
          quantity: number
          tax_rate: number
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          added_by?: string | null
          barcode?: string | null
          business_id: string
          created_at?: string | null
          discount?: number
          id?: string
          line_total?: number
          order_id: string
          product_id?: string | null
          product_image?: string | null
          product_title: string
          quantity?: number
          tax_rate?: number
          unit_price?: number
        }
        Update: {
          added_by?: string | null
          barcode?: string | null
          business_id?: string
          created_at?: string | null
          discount?: number
          id?: string
          line_total?: number
          order_id?: string
          product_id?: string | null
          product_image?: string | null
          product_title?: string
          quantity?: number
          tax_rate?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "customer_order_items_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_orders: {
        Row: {
          applied_promo_code: string | null
          business_id: string
          completed_at: string | null
          created_at: string | null
          customer_name: string | null
          customer_phone: string | null
          discount_amount: number
          fulfilment_method: string
          grand_total: number
          guest_session_token: string
          id: string
          invoice_id: string | null
          notes: string | null
          order_channel: string
          order_number: string
          order_status: string
          paid_at: string | null
          payment_mode: string
          payment_status: string
          stock_deducted: boolean
          store_category: string | null
          subtotal: number
          table_id: string | null
          table_number: string | null
          tax_amount: number
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          applied_promo_code?: string | null
          business_id: string
          completed_at?: string | null
          created_at?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          discount_amount?: number
          fulfilment_method?: string
          grand_total?: number
          guest_session_token?: string
          id?: string
          invoice_id?: string | null
          notes?: string | null
          order_channel?: string
          order_number: string
          order_status?: string
          paid_at?: string | null
          payment_mode?: string
          payment_status?: string
          stock_deducted?: boolean
          store_category?: string | null
          subtotal?: number
          table_id?: string | null
          table_number?: string | null
          tax_amount?: number
          updated_at?: string | null
        }
        Update: {
          applied_promo_code?: string | null
          business_id?: string
          completed_at?: string | null
          created_at?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          discount_amount?: number
          fulfilment_method?: string
          grand_total?: number
          guest_session_token?: string
          id?: string
          invoice_id?: string | null
          notes?: string | null
          order_channel?: string
          order_number?: string
          order_status?: string
          paid_at?: string | null
          payment_mode?: string
          payment_status?: string
          stock_deducted?: boolean
          store_category?: string | null
          subtotal?: number
          table_id?: string | null
          table_number?: string | null
          tax_amount?: number
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customer_orders_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_orders_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "customer_orders_table_id_fkey"
            columns: ["table_id"]
            isOneToOne: false
            referencedRelation: "store_tables"
            referencedColumns: ["id"]
          },
        ]
      }
      customers: {
        Row: {
          address: string | null
          business_id: string
          created_at: string | null
          credit_limit: number | null
          current_balance: number | null
          email: string | null
          id: string
          is_active: boolean | null
          loyalty_points: number | null
          name: string
          phone: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          business_id: string
          created_at?: string | null
          credit_limit?: number | null
          current_balance?: number | null
          email?: string | null
          id?: string
          is_active?: boolean | null
          loyalty_points?: number | null
          name: string
          phone?: string | null
          updated_at?: string | null
        }
        Update: {
          address?: string | null
          business_id?: string
          created_at?: string | null
          credit_limit?: number | null
          current_balance?: number | null
          email?: string | null
          id?: string
          is_active?: boolean | null
          loyalty_points?: number | null
          name?: string
          phone?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "customers_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      dev_core_audit_logs: {
        Row: {
          action: string
          actor: string
          actor_role: string
          details: Json | null
          id: string
          ip_address: string | null
          severity: string | null
          target_entity: string
          target_id: string | null
          timestamp: string | null
        }
        ComputedFields: never
        Insert: {
          action: string
          actor: string
          actor_role: string
          details?: Json | null
          id?: string
          ip_address?: string | null
          severity?: string | null
          target_entity: string
          target_id?: string | null
          timestamp?: string | null
        }
        Update: {
          action?: string
          actor?: string
          actor_role?: string
          details?: Json | null
          id?: string
          ip_address?: string | null
          severity?: string | null
          target_entity?: string
          target_id?: string | null
          timestamp?: string | null
        }
        Relationships: []
      }
      dev_core_roles: {
        Row: {
          created_at: string
          description: string | null
          id: string
          is_system: boolean
          name: string
          permissions: NonNullable<Json>
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description?: string | null
          id: string
          is_system?: boolean
          name: string
          permissions?: NonNullable<Json>
          updated_at?: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          is_system?: boolean
          name?: string
          permissions?: NonNullable<Json>
          updated_at?: string
        }
        Relationships: []
      }
      dev_core_users: {
        Row: {
          created_at: string | null
          email: string
          id: string
          is_active: boolean | null
          is_permanent: boolean | null
          last_login_at: string | null
          must_change_password: boolean | null
          name: string
          password_hash: string
          permissions: Json | null
          role: string | null
          salt: string
          user_id: string | null
          username: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          email: string
          id?: string
          is_active?: boolean | null
          is_permanent?: boolean | null
          last_login_at?: string | null
          must_change_password?: boolean | null
          name: string
          password_hash: string
          permissions?: Json | null
          role?: string | null
          salt: string
          user_id?: string | null
          username: string
        }
        Update: {
          created_at?: string | null
          email?: string
          id?: string
          is_active?: boolean | null
          is_permanent?: boolean | null
          last_login_at?: string | null
          must_change_password?: boolean | null
          name?: string
          password_hash?: string
          permissions?: Json | null
          role?: string | null
          salt?: string
          user_id?: string | null
          username?: string
        }
        Relationships: []
      }
      enterprise_settings: {
        Row: {
          api_key_hash: string | null
          api_key_prefix: string | null
          api_key_preview: string | null
          auto_ledger_split: boolean
          business_id: string
          cname_target: string
          created_at: string
          custom_domain: string | null
          dns_verified_at: string | null
          domain_status: string
          id: string
          royalty_rate: number
          settlement_period: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          api_key_hash?: string | null
          api_key_prefix?: string | null
          api_key_preview?: string | null
          auto_ledger_split?: boolean
          business_id: string
          cname_target?: string
          created_at?: string
          custom_domain?: string | null
          dns_verified_at?: string | null
          domain_status?: string
          id?: string
          royalty_rate?: number
          settlement_period?: string
          updated_at?: string
        }
        Update: {
          api_key_hash?: string | null
          api_key_prefix?: string | null
          api_key_preview?: string | null
          auto_ledger_split?: boolean
          business_id?: string
          cname_target?: string
          created_at?: string
          custom_domain?: string | null
          dns_verified_at?: string | null
          domain_status?: string
          id?: string
          royalty_rate?: number
          settlement_period?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "enterprise_settings_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: true
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      held_carts: {
        Row: {
          business_id: string
          cashier_id: string | null
          created_at: string | null
          customer_name: string | null
          customer_phone: string | null
          discount: number | null
          held_number: string
          id: string
          items: NonNullable<Json>
          notes: string | null
          outlet_id: string | null
          subtotal: number | null
          tax: number | null
          total: number | null
        }
        ComputedFields: never
        Insert: {
          business_id: string
          cashier_id?: string | null
          created_at?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          discount?: number | null
          held_number: string
          id?: string
          items?: NonNullable<Json>
          notes?: string | null
          outlet_id?: string | null
          subtotal?: number | null
          tax?: number | null
          total?: number | null
        }
        Update: {
          business_id?: string
          cashier_id?: string | null
          created_at?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          discount?: number | null
          held_number?: string
          id?: string
          items?: NonNullable<Json>
          notes?: string | null
          outlet_id?: string | null
          subtotal?: number | null
          tax?: number | null
          total?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "held_carts_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "held_carts_outlet_id_fkey"
            columns: ["outlet_id"]
            isOneToOne: false
            referencedRelation: "outlets"
            referencedColumns: ["id"]
          },
        ]
      }
      inventory_movements: {
        Row: {
          actor: string | null
          business_id: string
          created_at: string | null
          id: string
          movement_type: string
          notes: string | null
          product_id: string
          quantity_delta: number
          reference_id: string | null
          stock_after: number
          stock_before: number
        }
        ComputedFields: never
        Insert: {
          actor?: string | null
          business_id: string
          created_at?: string | null
          id?: string
          movement_type: string
          notes?: string | null
          product_id: string
          quantity_delta: number
          reference_id?: string | null
          stock_after: number
          stock_before: number
        }
        Update: {
          actor?: string | null
          business_id?: string
          created_at?: string | null
          id?: string
          movement_type?: string
          notes?: string | null
          product_id?: string
          quantity_delta?: number
          reference_id?: string | null
          stock_after?: number
          stock_before?: number
        }
        Relationships: [
          {
            foreignKeyName: "inventory_movements_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "inventory_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      invoice_items: {
        Row: {
          barcode: string | null
          business_id: string
          created_at: string | null
          discount: number | null
          id: string
          invoice_id: string
          line_total: number
          notes: string | null
          product_id: string | null
          product_title: string
          quantity: number
          tax_rate: number | null
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          barcode?: string | null
          business_id: string
          created_at?: string | null
          discount?: number | null
          id?: string
          invoice_id: string
          line_total?: number
          notes?: string | null
          product_id?: string | null
          product_title: string
          quantity?: number
          tax_rate?: number | null
          unit_price?: number
        }
        Update: {
          barcode?: string | null
          business_id?: string
          created_at?: string | null
          discount?: number | null
          id?: string
          invoice_id?: string
          line_total?: number
          notes?: string | null
          product_id?: string | null
          product_title?: string
          quantity?: number
          tax_rate?: number | null
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "invoice_items_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_items_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoice_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      invoices: {
        Row: {
          business_id: string
          card_ref_code: string | null
          cash_tendered: number | null
          cashier_id: string | null
          cashier_name: string | null
          change_due: number | null
          created_at: string | null
          customer_id: string | null
          customer_name: string | null
          customer_phone: string | null
          discount_amount: number | null
          donation_amount: number | null
          grand_total: number
          id: string
          idempotency_key: string | null
          invoice_number: string
          notes: string | null
          order_status: string | null
          outlet_id: string | null
          payment_method: string | null
          payment_status: string | null
          shift_id: string | null
          split_details: Json | null
          subtotal: number
          tax_amount: number | null
          terminal_id: string | null
          upi_ref: string | null
        }
        ComputedFields: never
        Insert: {
          business_id: string
          card_ref_code?: string | null
          cash_tendered?: number | null
          cashier_id?: string | null
          cashier_name?: string | null
          change_due?: number | null
          created_at?: string | null
          customer_id?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          discount_amount?: number | null
          donation_amount?: number | null
          grand_total?: number
          id?: string
          idempotency_key?: string | null
          invoice_number: string
          notes?: string | null
          order_status?: string | null
          outlet_id?: string | null
          payment_method?: string | null
          payment_status?: string | null
          shift_id?: string | null
          split_details?: Json | null
          subtotal?: number
          tax_amount?: number | null
          terminal_id?: string | null
          upi_ref?: string | null
        }
        Update: {
          business_id?: string
          card_ref_code?: string | null
          cash_tendered?: number | null
          cashier_id?: string | null
          cashier_name?: string | null
          change_due?: number | null
          created_at?: string | null
          customer_id?: string | null
          customer_name?: string | null
          customer_phone?: string | null
          discount_amount?: number | null
          donation_amount?: number | null
          grand_total?: number
          id?: string
          idempotency_key?: string | null
          invoice_number?: string
          notes?: string | null
          order_status?: string | null
          outlet_id?: string | null
          payment_method?: string | null
          payment_status?: string | null
          shift_id?: string | null
          split_details?: Json | null
          subtotal?: number
          tax_amount?: number | null
          terminal_id?: string | null
          upi_ref?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "invoices_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_customer_id_fkey"
            columns: ["customer_id"]
            isOneToOne: false
            referencedRelation: "customers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_outlet_id_fkey"
            columns: ["outlet_id"]
            isOneToOne: false
            referencedRelation: "outlets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "invoices_terminal_id_fkey"
            columns: ["terminal_id"]
            isOneToOne: false
            referencedRelation: "pos_terminals"
            referencedColumns: ["id"]
          },
        ]
      }
      media_assets: {
        Row: {
          bucket_id: string
          business_id: string
          created_at: string
          entity_id: string | null
          entity_type: string
          file_name: string
          id: string
          mime_type: string | null
          public_url: string | null
          size_bytes: number | null
          storage_path: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          bucket_id: string
          business_id: string
          created_at?: string
          entity_id?: string | null
          entity_type: string
          file_name: string
          id?: string
          mime_type?: string | null
          public_url?: string | null
          size_bytes?: number | null
          storage_path: string
          uploaded_by?: string | null
        }
        Update: {
          bucket_id?: string
          business_id?: string
          created_at?: string
          entity_id?: string | null
          entity_type?: string
          file_name?: string
          id?: string
          mime_type?: string | null
          public_url?: string | null
          size_bytes?: number | null
          storage_path?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "media_assets_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          business_id: string | null
          created_at: string
          id: string
          is_read: boolean
          message: string
          metadata: NonNullable<Json>
          outlet_id: string | null
          recipient_user_id: string | null
          title: string
          type: string
        }
        ComputedFields: never
        Insert: {
          business_id?: string | null
          created_at?: string
          id?: string
          is_read?: boolean
          message: string
          metadata?: NonNullable<Json>
          outlet_id?: string | null
          recipient_user_id?: string | null
          title: string
          type?: string
        }
        Update: {
          business_id?: string | null
          created_at?: string
          id?: string
          is_read?: boolean
          message?: string
          metadata?: NonNullable<Json>
          outlet_id?: string | null
          recipient_user_id?: string | null
          title?: string
          type?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "notifications_outlet_id_fkey"
            columns: ["outlet_id"]
            isOneToOne: false
            referencedRelation: "outlets"
            referencedColumns: ["id"]
          },
        ]
      }
      order_alarms: {
        Row: {
          acknowledged_at: string | null
          business_id: string
          created_at: string | null
          delivery_channel: string
          delivery_status: string
          id: string
          message: string
          order_id: string
          triggered_by: string
        }
        ComputedFields: never
        Insert: {
          acknowledged_at?: string | null
          business_id: string
          created_at?: string | null
          delivery_channel?: string
          delivery_status?: string
          id?: string
          message?: string
          order_id: string
          triggered_by: string
        }
        Update: {
          acknowledged_at?: string | null
          business_id?: string
          created_at?: string | null
          delivery_channel?: string
          delivery_status?: string
          id?: string
          message?: string
          order_id?: string
          triggered_by?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_alarms_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_alarms_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_payments: {
        Row: {
          amount: number
          business_id: string
          cash_tendered: number | null
          change_due: number | null
          created_at: string | null
          id: string
          idempotency_key: string | null
          order_id: string
          payment_method: string
          processed_by: string | null
          reference_id: string | null
          split_details: Json | null
          status: string
        }
        ComputedFields: never
        Insert: {
          amount?: number
          business_id: string
          cash_tendered?: number | null
          change_due?: number | null
          created_at?: string | null
          id?: string
          idempotency_key?: string | null
          order_id: string
          payment_method: string
          processed_by?: string | null
          reference_id?: string | null
          split_details?: Json | null
          status?: string
        }
        Update: {
          amount?: number
          business_id?: string
          cash_tendered?: number | null
          change_due?: number | null
          created_at?: string | null
          id?: string
          idempotency_key?: string | null
          order_id?: string
          payment_method?: string
          processed_by?: string | null
          reference_id?: string | null
          split_details?: Json | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_payments_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_payments_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_push_subscriptions: {
        Row: {
          business_id: string
          created_at: string | null
          guest_session_token: string
          id: string
          order_id: string | null
          subscription: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          business_id: string
          created_at?: string | null
          guest_session_token: string
          id?: string
          order_id?: string | null
          subscription: NonNullable<Json>
        }
        Update: {
          business_id?: string
          created_at?: string | null
          guest_session_token?: string
          id?: string
          order_id?: string | null
          subscription?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "order_push_subscriptions_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_push_subscriptions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      order_status_history: {
        Row: {
          actor: string | null
          actor_role: string | null
          business_id: string
          created_at: string | null
          from_payment_status: string | null
          from_status: string | null
          id: string
          notes: string | null
          order_id: string
          to_payment_status: string | null
          to_status: string
        }
        ComputedFields: never
        Insert: {
          actor?: string | null
          actor_role?: string | null
          business_id: string
          created_at?: string | null
          from_payment_status?: string | null
          from_status?: string | null
          id?: string
          notes?: string | null
          order_id: string
          to_payment_status?: string | null
          to_status: string
        }
        Update: {
          actor?: string | null
          actor_role?: string | null
          business_id?: string
          created_at?: string | null
          from_payment_status?: string | null
          from_status?: string | null
          id?: string
          notes?: string | null
          order_id?: string
          to_payment_status?: string | null
          to_status?: string
        }
        Relationships: [
          {
            foreignKeyName: "order_status_history_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_status_history_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "customer_orders"
            referencedColumns: ["id"]
          },
        ]
      }
      outlets: {
        Row: {
          address: string | null
          business_id: string
          code: string
          created_at: string | null
          id: string
          is_active: boolean
          is_primary: boolean
          manager_name: string | null
          name: string
          phone: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          business_id: string
          code: string
          created_at?: string | null
          id?: string
          is_active?: boolean
          is_primary?: boolean
          manager_name?: string | null
          name: string
          phone?: string | null
          updated_at?: string | null
        }
        Update: {
          address?: string | null
          business_id?: string
          code?: string
          created_at?: string | null
          id?: string
          is_active?: boolean
          is_primary?: boolean
          manager_name?: string | null
          name?: string
          phone?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "outlets_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      payments: {
        Row: {
          amount: number
          business_id: string
          created_at: string | null
          id: string
          invoice_id: string | null
          payment_method: string
          reference_id: string | null
          status: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number
          business_id: string
          created_at?: string | null
          id?: string
          invoice_id?: string | null
          payment_method: string
          reference_id?: string | null
          status?: string | null
        }
        Update: {
          amount?: number
          business_id?: string
          created_at?: string | null
          id?: string
          invoice_id?: string | null
          payment_method?: string
          reference_id?: string | null
          status?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "payments_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "payments_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
        ]
      }
      permissions: {
        Row: {
          category: string
          description: string | null
          id: string
          name: string
          permission_key: string
        }
        ComputedFields: never
        Insert: {
          category: string
          description?: string | null
          id?: string
          name: string
          permission_key: string
        }
        Update: {
          category?: string
          description?: string | null
          id?: string
          name?: string
          permission_key?: string
        }
        Relationships: []
      }
      plan_enquiries: {
        Row: {
          billing_cycle: string
          created_at: string | null
          customer_email: string
          customer_name: string
          customer_phone: string
          id: string
          message: string | null
          plan_id: string | null
          plan_name: string
          price: number
          status: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          billing_cycle?: string
          created_at?: string | null
          customer_email: string
          customer_name: string
          customer_phone: string
          id?: string
          message?: string | null
          plan_id?: string | null
          plan_name: string
          price?: number
          status?: string | null
          updated_at?: string | null
        }
        Update: {
          billing_cycle?: string
          created_at?: string | null
          customer_email?: string
          customer_name?: string
          customer_phone?: string
          id?: string
          message?: string | null
          plan_id?: string | null
          plan_name?: string
          price?: number
          status?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "plan_enquiries_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "pricing_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      plan_features: {
        Row: {
          category: string
          created_at: string | null
          feature_key: string
          feature_name: string
          id: string
          is_enabled: boolean
          plan_id: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string | null
          feature_key: string
          feature_name: string
          id?: string
          is_enabled?: boolean
          plan_id: string
          updated_at?: string | null
        }
        Update: {
          category?: string
          created_at?: string | null
          feature_key?: string
          feature_name?: string
          id?: string
          is_enabled?: boolean
          plan_id?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "plan_features_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "pricing_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      pos_terminals: {
        Row: {
          business_id: string
          created_at: string | null
          device_fingerprint: string | null
          id: string
          ip_address: string | null
          is_active: boolean
          last_ping_at: string | null
          name: string
          outlet_id: string | null
          status: string
          terminal_code: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          business_id: string
          created_at?: string | null
          device_fingerprint?: string | null
          id?: string
          ip_address?: string | null
          is_active?: boolean
          last_ping_at?: string | null
          name: string
          outlet_id?: string | null
          status?: string
          terminal_code: string
          updated_at?: string | null
        }
        Update: {
          business_id?: string
          created_at?: string | null
          device_fingerprint?: string | null
          id?: string
          ip_address?: string | null
          is_active?: boolean
          last_ping_at?: string | null
          name?: string
          outlet_id?: string | null
          status?: string
          terminal_code?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "pos_terminals_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "pos_terminals_outlet_id_fkey"
            columns: ["outlet_id"]
            isOneToOne: false
            referencedRelation: "outlets"
            referencedColumns: ["id"]
          },
        ]
      }
      pricing_plans: {
        Row: {
          annual_price: number
          badge: string | null
          created_at: string | null
          description: string
          features: NonNullable<Json>
          id: string
          is_active: boolean
          monthly_price: number
          name: string
          outlet_limit: number | null
          product_limit: number | null
          sort_order: number
          staff_limit: number
          terminal_limit: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          annual_price?: number
          badge?: string | null
          created_at?: string | null
          description: string
          features?: NonNullable<Json>
          id: string
          is_active?: boolean
          monthly_price?: number
          name: string
          outlet_limit?: number | null
          product_limit?: number | null
          sort_order?: number
          staff_limit?: number
          terminal_limit?: number | null
          updated_at?: string | null
        }
        Update: {
          annual_price?: number
          badge?: string | null
          created_at?: string | null
          description?: string
          features?: NonNullable<Json>
          id?: string
          is_active?: boolean
          monthly_price?: number
          name?: string
          outlet_limit?: number | null
          product_limit?: number | null
          sort_order?: number
          staff_limit?: number
          terminal_limit?: number | null
          updated_at?: string | null
        }
        Relationships: []
      }
      product_variants: {
        Row: {
          additional_price: number
          barcode: string
          business_id: string
          created_at: string
          id: string
          is_active: boolean
          product_id: string
          sku: string
          stock: number
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          additional_price?: number
          barcode: string
          business_id: string
          created_at?: string
          id?: string
          is_active?: boolean
          product_id: string
          sku: string
          stock?: number
          title: string
          updated_at?: string
        }
        Update: {
          additional_price?: number
          barcode?: string
          business_id?: string
          created_at?: string
          id?: string
          is_active?: boolean
          product_id?: string
          sku?: string
          stock?: number
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_variants_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_variants_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          barcode: string
          brand_name: string | null
          business_id: string
          category_id: string | null
          category_name: string | null
          cost_price: number | null
          created_at: string | null
          description: string | null
          display_order: number
          id: string
          image_url: string | null
          is_active: boolean | null
          is_featured: boolean
          low_stock_threshold: number | null
          mrp: number | null
          selling_price: number
          sku: string
          stock: number
          storage_path: string | null
          tax_rate: number | null
          title: string
          unit: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          barcode: string
          brand_name?: string | null
          business_id: string
          category_id?: string | null
          category_name?: string | null
          cost_price?: number | null
          created_at?: string | null
          description?: string | null
          display_order?: number
          id?: string
          image_url?: string | null
          is_active?: boolean | null
          is_featured?: boolean
          low_stock_threshold?: number | null
          mrp?: number | null
          selling_price?: number
          sku: string
          stock?: number
          storage_path?: string | null
          tax_rate?: number | null
          title: string
          unit?: string | null
          updated_at?: string | null
        }
        Update: {
          barcode?: string
          brand_name?: string | null
          business_id?: string
          category_id?: string | null
          category_name?: string | null
          cost_price?: number | null
          created_at?: string | null
          description?: string | null
          display_order?: number
          id?: string
          image_url?: string | null
          is_active?: boolean | null
          is_featured?: boolean
          low_stock_threshold?: number | null
          mrp?: number | null
          selling_price?: number
          sku?: string
          stock?: number
          storage_path?: string | null
          tax_rate?: number | null
          title?: string
          unit?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "products_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_category_id_fkey"
            columns: ["category_id"]
            isOneToOne: false
            referencedRelation: "categories"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          created_at: string | null
          email: string
          full_name: string
          id: string
          phone: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          created_at?: string | null
          email: string
          full_name: string
          id: string
          phone?: string | null
          updated_at?: string | null
        }
        Update: {
          avatar_url?: string | null
          created_at?: string | null
          email?: string
          full_name?: string
          id?: string
          phone?: string | null
          updated_at?: string | null
        }
        Relationships: []
      }
      promotions: {
        Row: {
          business_id: string
          buy_qty: number | null
          code: string
          created_at: string | null
          discount_value: number | null
          expires_at: string | null
          get_qty: number | null
          id: string
          is_active: boolean | null
          min_cart_value: number | null
          promo_type: string
          starts_at: string | null
          title: string
          usage_count: number | null
        }
        ComputedFields: never
        Insert: {
          business_id: string
          buy_qty?: number | null
          code: string
          created_at?: string | null
          discount_value?: number | null
          expires_at?: string | null
          get_qty?: number | null
          id?: string
          is_active?: boolean | null
          min_cart_value?: number | null
          promo_type: string
          starts_at?: string | null
          title: string
          usage_count?: number | null
        }
        Update: {
          business_id?: string
          buy_qty?: number | null
          code?: string
          created_at?: string | null
          discount_value?: number | null
          expires_at?: string | null
          get_qty?: number | null
          id?: string
          is_active?: boolean | null
          min_cart_value?: number | null
          promo_type?: string
          starts_at?: string | null
          title?: string
          usage_count?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "promotions_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      purchase_orders: {
        Row: {
          business_id: string
          created_at: string | null
          expected_delivery: string | null
          id: string
          items: Json | null
          notes: string | null
          outlet_id: string | null
          po_number: string
          received_at: string | null
          status: string | null
          supplier_id: string
          supplier_name: string | null
          total_cost: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          business_id: string
          created_at?: string | null
          expected_delivery?: string | null
          id?: string
          items?: Json | null
          notes?: string | null
          outlet_id?: string | null
          po_number: string
          received_at?: string | null
          status?: string | null
          supplier_id: string
          supplier_name?: string | null
          total_cost?: number | null
          updated_at?: string | null
        }
        Update: {
          business_id?: string
          created_at?: string | null
          expected_delivery?: string | null
          id?: string
          items?: Json | null
          notes?: string | null
          outlet_id?: string | null
          po_number?: string
          received_at?: string | null
          status?: string | null
          supplier_id?: string
          supplier_name?: string | null
          total_cost?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "purchase_orders_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_orders_outlet_id_fkey"
            columns: ["outlet_id"]
            isOneToOne: false
            referencedRelation: "outlets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "purchase_orders_supplier_id_fkey"
            columns: ["supplier_id"]
            isOneToOne: false
            referencedRelation: "suppliers"
            referencedColumns: ["id"]
          },
        ]
      }
      refund_items: {
        Row: {
          business_id: string
          created_at: string
          id: string
          product_id: string | null
          product_title: string
          quantity: number
          refund_amount: number
          refund_id: string
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          business_id: string
          created_at?: string
          id?: string
          product_id?: string | null
          product_title: string
          quantity?: number
          refund_amount?: number
          refund_id: string
          unit_price?: number
        }
        Update: {
          business_id?: string
          created_at?: string
          id?: string
          product_id?: string | null
          product_title?: string
          quantity?: number
          refund_amount?: number
          refund_id?: string
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "refund_items_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "refund_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "refund_items_refund_id_fkey"
            columns: ["refund_id"]
            isOneToOne: false
            referencedRelation: "refunds"
            referencedColumns: ["id"]
          },
        ]
      }
      refunds: {
        Row: {
          business_id: string
          created_at: string
          id: string
          invoice_id: string
          outlet_id: string | null
          processed_by: string | null
          reason: string | null
          refund_mode: string
          refund_number: string
          total_refund_amount: number
        }
        ComputedFields: never
        Insert: {
          business_id: string
          created_at?: string
          id?: string
          invoice_id: string
          outlet_id?: string | null
          processed_by?: string | null
          reason?: string | null
          refund_mode?: string
          refund_number: string
          total_refund_amount?: number
        }
        Update: {
          business_id?: string
          created_at?: string
          id?: string
          invoice_id?: string
          outlet_id?: string | null
          processed_by?: string | null
          reason?: string | null
          refund_mode?: string
          refund_number?: string
          total_refund_amount?: number
        }
        Relationships: [
          {
            foreignKeyName: "refunds_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "refunds_invoice_id_fkey"
            columns: ["invoice_id"]
            isOneToOne: false
            referencedRelation: "invoices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "refunds_outlet_id_fkey"
            columns: ["outlet_id"]
            isOneToOne: false
            referencedRelation: "outlets"
            referencedColumns: ["id"]
          },
        ]
      }
      shifts: {
        Row: {
          business_id: string
          card_sales: number | null
          cash_difference: number | null
          cash_sales: number | null
          cashier_id: string
          cashier_name: string
          closed_at: string | null
          closing_cash: number | null
          expected_cash: number | null
          expenses_total: number | null
          id: string
          khata_sales: number | null
          notes: string | null
          opened_at: string | null
          opening_cash: number | null
          outlet_id: string | null
          pay_ins: number | null
          pay_outs: number | null
          shift_number: string | null
          status: string | null
          terminal_id: string | null
          total_sales: number | null
          upi_sales: number | null
          variance_type: string | null
        }
        ComputedFields: never
        Insert: {
          business_id: string
          card_sales?: number | null
          cash_difference?: number | null
          cash_sales?: number | null
          cashier_id: string
          cashier_name: string
          closed_at?: string | null
          closing_cash?: number | null
          expected_cash?: number | null
          expenses_total?: number | null
          id?: string
          khata_sales?: number | null
          notes?: string | null
          opened_at?: string | null
          opening_cash?: number | null
          outlet_id?: string | null
          pay_ins?: number | null
          pay_outs?: number | null
          shift_number?: string | null
          status?: string | null
          terminal_id?: string | null
          total_sales?: number | null
          upi_sales?: number | null
          variance_type?: string | null
        }
        Update: {
          business_id?: string
          card_sales?: number | null
          cash_difference?: number | null
          cash_sales?: number | null
          cashier_id?: string
          cashier_name?: string
          closed_at?: string | null
          closing_cash?: number | null
          expected_cash?: number | null
          expenses_total?: number | null
          id?: string
          khata_sales?: number | null
          notes?: string | null
          opened_at?: string | null
          opening_cash?: number | null
          outlet_id?: string | null
          pay_ins?: number | null
          pay_outs?: number | null
          shift_number?: string | null
          status?: string | null
          terminal_id?: string | null
          total_sales?: number | null
          upi_sales?: number | null
          variance_type?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "shifts_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "shifts_outlet_id_fkey"
            columns: ["outlet_id"]
            isOneToOne: false
            referencedRelation: "outlets"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_records: {
        Row: {
          avatar_url: string | null
          business_id: string
          can_give_discount: boolean | null
          commission_rate: number | null
          created_at: string | null
          email: string | null
          employee_id: string
          id: string
          is_active: boolean | null
          last_login_at: string | null
          name: string
          outlet_id: string | null
          password_hash: string | null
          permissions: Json | null
          pin_hash: string
          role: string
          total_sales_generated: number | null
          updated_at: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          business_id: string
          can_give_discount?: boolean | null
          commission_rate?: number | null
          created_at?: string | null
          email?: string | null
          employee_id: string
          id?: string
          is_active?: boolean | null
          last_login_at?: string | null
          name: string
          outlet_id?: string | null
          password_hash?: string | null
          permissions?: Json | null
          pin_hash: string
          role: string
          total_sales_generated?: number | null
          updated_at?: string | null
          user_id?: string | null
        }
        Update: {
          avatar_url?: string | null
          business_id?: string
          can_give_discount?: boolean | null
          commission_rate?: number | null
          created_at?: string | null
          email?: string | null
          employee_id?: string
          id?: string
          is_active?: boolean | null
          last_login_at?: string | null
          name?: string
          outlet_id?: string | null
          password_hash?: string | null
          permissions?: Json | null
          pin_hash?: string
          role?: string
          total_sales_generated?: number | null
          updated_at?: string | null
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "staff_records_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_records_outlet_id_fkey"
            columns: ["outlet_id"]
            isOneToOne: false
            referencedRelation: "outlets"
            referencedColumns: ["id"]
          },
        ]
      }
      staff_sessions: {
        Row: {
          business_id: string
          created_at: string | null
          expires_at: string
          id: string
          revoked_at: string | null
          role: string
          staff_id: string
          token_hash: string
        }
        ComputedFields: never
        Insert: {
          business_id: string
          created_at?: string | null
          expires_at: string
          id?: string
          revoked_at?: string | null
          role: string
          staff_id: string
          token_hash: string
        }
        Update: {
          business_id?: string
          created_at?: string | null
          expires_at?: string
          id?: string
          revoked_at?: string | null
          role?: string
          staff_id?: string
          token_hash?: string
        }
        Relationships: [
          {
            foreignKeyName: "staff_sessions_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "staff_sessions_staff_id_fkey"
            columns: ["staff_id"]
            isOneToOne: false
            referencedRelation: "staff_records"
            referencedColumns: ["id"]
          },
        ]
      }
      stock_movements: {
        Row: {
          business_id: string
          created_at: string
          id: string
          movement_type: string
          outlet_id: string | null
          performed_by: string | null
          product_id: string
          quantity_delta: number
          reason: string | null
          reference_id: string | null
          stock_after: number
          stock_before: number
        }
        ComputedFields: never
        Insert: {
          business_id: string
          created_at?: string
          id?: string
          movement_type: string
          outlet_id?: string | null
          performed_by?: string | null
          product_id: string
          quantity_delta: number
          reason?: string | null
          reference_id?: string | null
          stock_after: number
          stock_before: number
        }
        Update: {
          business_id?: string
          created_at?: string
          id?: string
          movement_type?: string
          outlet_id?: string | null
          performed_by?: string | null
          product_id?: string
          quantity_delta?: number
          reason?: string | null
          reference_id?: string | null
          stock_after?: number
          stock_before?: number
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_outlet_id_fkey"
            columns: ["outlet_id"]
            isOneToOne: false
            referencedRelation: "outlets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      store_customization_drafts: {
        Row: {
          business_id: string
          created_at: string | null
          draft_config: NonNullable<Json>
          id: string
          updated_at: string | null
          updated_by: string | null
        }
        ComputedFields: never
        Insert: {
          business_id: string
          created_at?: string | null
          draft_config?: NonNullable<Json>
          id?: string
          updated_at?: string | null
          updated_by?: string | null
        }
        Update: {
          business_id?: string
          created_at?: string | null
          draft_config?: NonNullable<Json>
          id?: string
          updated_at?: string | null
          updated_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "store_customization_drafts_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: true
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      store_customizations: {
        Row: {
          business_id: string
          created_at: string | null
          id: string
          is_published: boolean
          published_at: string | null
          published_config: NonNullable<Json>
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          business_id: string
          created_at?: string | null
          id?: string
          is_published?: boolean
          published_at?: string | null
          published_config?: NonNullable<Json>
          updated_at?: string | null
        }
        Update: {
          business_id?: string
          created_at?: string | null
          id?: string
          is_published?: boolean
          published_at?: string | null
          published_config?: NonNullable<Json>
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "store_customizations_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: true
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      store_expenses: {
        Row: {
          amount: number
          business_id: string
          category: string
          created_at: string | null
          id: string
          notes: string | null
          outlet_id: string | null
          paid_to: string | null
          payment_method: string | null
          recorded_by: string | null
          shift_id: string | null
          title: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number
          business_id: string
          category: string
          created_at?: string | null
          id?: string
          notes?: string | null
          outlet_id?: string | null
          paid_to?: string | null
          payment_method?: string | null
          recorded_by?: string | null
          shift_id?: string | null
          title: string
          updated_at?: string | null
        }
        Update: {
          amount?: number
          business_id?: string
          category?: string
          created_at?: string | null
          id?: string
          notes?: string | null
          outlet_id?: string | null
          paid_to?: string | null
          payment_method?: string | null
          recorded_by?: string | null
          shift_id?: string | null
          title?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "store_expenses_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_expenses_outlet_id_fkey"
            columns: ["outlet_id"]
            isOneToOne: false
            referencedRelation: "outlets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_expenses_shift_id_fkey"
            columns: ["shift_id"]
            isOneToOne: false
            referencedRelation: "shifts"
            referencedColumns: ["id"]
          },
        ]
      }
      store_memberships: {
        Row: {
          business_id: string
          created_at: string | null
          id: string
          is_active: boolean | null
          outlet_id: string | null
          role: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          business_id: string
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          outlet_id?: string | null
          role: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          business_id?: string
          created_at?: string | null
          id?: string
          is_active?: boolean | null
          outlet_id?: string | null
          role?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_memberships_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "store_memberships_outlet_id_fkey"
            columns: ["outlet_id"]
            isOneToOne: false
            referencedRelation: "outlets"
            referencedColumns: ["id"]
          },
        ]
      }
      store_settings: {
        Row: {
          address: string | null
          allow_guest_orders: boolean
          business_id: string
          created_at: string | null
          default_language: string
          gstin: string | null
          id: string
          kiosk_sound_enabled: boolean
          legal_name: string | null
          live_cart_eta_minutes: number
          live_cart_label: string
          live_cart_message: string
          opening_hours: NonNullable<Json>
          operating_hours: NonNullable<Json>
          payment_mode: string
          phone: string | null
          pick_eta_minutes: number
          pick_label: string
          pick_message: string
          receipt_footer: string | null
          receipt_header: string | null
          receipt_paper_size: string
          tax_inclusive: boolean
          updated_at: string | null
          upi_merchant_name: string | null
          upi_vpa: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          allow_guest_orders?: boolean
          business_id: string
          created_at?: string | null
          default_language?: string
          gstin?: string | null
          id?: string
          kiosk_sound_enabled?: boolean
          legal_name?: string | null
          live_cart_eta_minutes?: number
          live_cart_label?: string
          live_cart_message?: string
          opening_hours?: NonNullable<Json>
          operating_hours?: NonNullable<Json>
          payment_mode?: string
          phone?: string | null
          pick_eta_minutes?: number
          pick_label?: string
          pick_message?: string
          receipt_footer?: string | null
          receipt_header?: string | null
          receipt_paper_size?: string
          tax_inclusive?: boolean
          updated_at?: string | null
          upi_merchant_name?: string | null
          upi_vpa?: string | null
        }
        Update: {
          address?: string | null
          allow_guest_orders?: boolean
          business_id?: string
          created_at?: string | null
          default_language?: string
          gstin?: string | null
          id?: string
          kiosk_sound_enabled?: boolean
          legal_name?: string | null
          live_cart_eta_minutes?: number
          live_cart_label?: string
          live_cart_message?: string
          opening_hours?: NonNullable<Json>
          operating_hours?: NonNullable<Json>
          payment_mode?: string
          phone?: string | null
          pick_eta_minutes?: number
          pick_label?: string
          pick_message?: string
          receipt_footer?: string | null
          receipt_header?: string | null
          receipt_paper_size?: string
          tax_inclusive?: boolean
          updated_at?: string | null
          upi_merchant_name?: string | null
          upi_vpa?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "store_settings_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: true
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      store_storage_quotas: {
        Row: {
          backup_status: string
          business_id: string
          created_at: string
          id: string
          last_backup_at: string | null
          storage_limit_mb: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          backup_status?: string
          business_id: string
          created_at?: string
          id?: string
          last_backup_at?: string | null
          storage_limit_mb?: number
          updated_at?: string
        }
        Update: {
          backup_status?: string
          business_id?: string
          created_at?: string
          id?: string
          last_backup_at?: string | null
          storage_limit_mb?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "store_storage_quotas_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: true
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      store_tables: {
        Row: {
          business_id: string
          capacity: number
          created_at: string | null
          id: string
          is_active: boolean
          public_token: string
          status: string
          table_name: string | null
          table_number: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          business_id: string
          capacity?: number
          created_at?: string | null
          id?: string
          is_active?: boolean
          public_token?: string
          status?: string
          table_name?: string | null
          table_number: string
          updated_at?: string | null
        }
        Update: {
          business_id?: string
          capacity?: number
          created_at?: string | null
          id?: string
          is_active?: boolean
          public_token?: string
          status?: string
          table_name?: string | null
          table_number?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "store_tables_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      subscription_events: {
        Row: {
          actor: string
          actor_role: string
          business_id: string
          created_at: string | null
          event_type: string
          id: string
          metadata: Json | null
          new_plan_id: string
          old_plan_id: string | null
          reason: string | null
        }
        ComputedFields: never
        Insert: {
          actor: string
          actor_role: string
          business_id: string
          created_at?: string | null
          event_type: string
          id?: string
          metadata?: Json | null
          new_plan_id: string
          old_plan_id?: string | null
          reason?: string | null
        }
        Update: {
          actor?: string
          actor_role?: string
          business_id?: string
          created_at?: string | null
          event_type?: string
          id?: string
          metadata?: Json | null
          new_plan_id?: string
          old_plan_id?: string | null
          reason?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "subscription_events_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      subscriptions: {
        Row: {
          annual_price: number | null
          billing_cycle: string | null
          business_id: string
          created_at: string | null
          current_period_end: string | null
          current_period_start: string | null
          id: string
          monthly_price: number | null
          outlet_limit: number | null
          plan_id: string | null
          plan_tier: string
          product_limit: number | null
          staff_limit: number | null
          status: string
          terminal_limit: number | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          annual_price?: number | null
          billing_cycle?: string | null
          business_id: string
          created_at?: string | null
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          monthly_price?: number | null
          outlet_limit?: number | null
          plan_id?: string | null
          plan_tier?: string
          product_limit?: number | null
          staff_limit?: number | null
          status?: string
          terminal_limit?: number | null
          updated_at?: string | null
        }
        Update: {
          annual_price?: number | null
          billing_cycle?: string | null
          business_id?: string
          created_at?: string | null
          current_period_end?: string | null
          current_period_start?: string | null
          id?: string
          monthly_price?: number | null
          outlet_limit?: number | null
          plan_id?: string | null
          plan_tier?: string
          product_limit?: number | null
          staff_limit?: number | null
          status?: string
          terminal_limit?: number | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: true
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "pricing_plans"
            referencedColumns: ["id"]
          },
        ]
      }
      suppliers: {
        Row: {
          address: string | null
          business_id: string
          company_name: string | null
          contact_person: string | null
          created_at: string | null
          email: string | null
          gstin: string | null
          id: string
          is_active: boolean | null
          name: string
          outstanding_balance: number | null
          payment_terms: string | null
          phone: string | null
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          business_id: string
          company_name?: string | null
          contact_person?: string | null
          created_at?: string | null
          email?: string | null
          gstin?: string | null
          id?: string
          is_active?: boolean | null
          name: string
          outstanding_balance?: number | null
          payment_terms?: string | null
          phone?: string | null
          updated_at?: string | null
        }
        Update: {
          address?: string | null
          business_id?: string
          company_name?: string | null
          contact_person?: string | null
          created_at?: string | null
          email?: string | null
          gstin?: string | null
          id?: string
          is_active?: boolean | null
          name?: string
          outstanding_balance?: number | null
          payment_terms?: string | null
          phone?: string | null
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "suppliers_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      support_inbox: {
        Row: {
          business_id: string | null
          created_at: string | null
          id: string
          message: string
          priority: string | null
          replies: Json | null
          sender_email: string
          sender_name: string | null
          status: string | null
          store_name: string | null
          subject: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          business_id?: string | null
          created_at?: string | null
          id?: string
          message: string
          priority?: string | null
          replies?: Json | null
          sender_email: string
          sender_name?: string | null
          status?: string | null
          store_name?: string | null
          subject: string
          updated_at?: string | null
        }
        Update: {
          business_id?: string | null
          created_at?: string | null
          id?: string
          message?: string
          priority?: string | null
          replies?: Json | null
          sender_email?: string
          sender_name?: string | null
          status?: string | null
          store_name?: string | null
          subject?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "support_inbox_business_id_fkey"
            columns: ["business_id"]
            isOneToOne: false
            referencedRelation: "businesses"
            referencedColumns: ["id"]
          },
        ]
      }
      system_settings: {
        Row: {
          category: string | null
          description: string | null
          key: string
          label: string | null
          updated_at: string | null
          updated_by: string | null
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          category?: string | null
          description?: string | null
          key: string
          label?: string | null
          updated_at?: string | null
          updated_by?: string | null
          value: NonNullable<Json>
        }
        Update: {
          category?: string | null
          description?: string | null
          key?: string
          label?: string | null
          updated_at?: string | null
          updated_by?: string | null
          value?: NonNullable<Json>
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      _get_valid_staff_session: {
        Args: { p_session_token: string }
        Returns: {
          business_id: string
          permissions: Json
          plan_id: string
          session_id: string
          staff_id: string
          staff_name: string
          staff_role: string
        }[]
      }
      _has_staff_perm: {
        Args: { p_perms: Json; p_required: string; p_role: string }
        Returns: boolean
      }
      adjust_product_stock: {
        Args: {
          p_business_id: string
          p_movement_type: string
          p_outlet_id?: string
          p_performed_by?: string
          p_product_id: string
          p_quantity: number
          p_reason?: string
        }
        Returns: Json
      }
      discover_active_stores: {
        Args: { p_query: string }
        Returns: {
          business_category: string
          id: string
          is_active: boolean
          logo_url: string
          name: string
          registration_status: string
          slug: string
        }[]
      }
      process_order_refund: {
        Args: {
          p_business_id: string
          p_invoice_id: string
          p_items?: Json
          p_processed_by: string
          p_reason?: string
          p_refund_mode: string
        }
        Returns: Json
      }
      process_pos_checkout: {
        Args: {
          p_business_id: string
          p_card_ref_code?: string
          p_cash_tendered?: number
          p_cashier_id: string
          p_cashier_name: string
          p_change_due?: number
          p_customer_id?: string
          p_customer_name?: string
          p_customer_phone?: string
          p_discount_amount?: number
          p_donation_amount?: number
          p_grand_total?: number
          p_idempotency_key: string
          p_invoice_number: string
          p_items?: Json
          p_notes?: string
          p_outlet_id?: string
          p_payment_method?: string
          p_shift_id?: string
          p_split_details?: Json
          p_subtotal?: number
          p_tax_amount?: number
          p_terminal_id?: string
          p_upi_ref?: string
        }
        Returns: Json
      }
      receive_purchase_order: {
        Args: { p_business_id: string; p_performed_by: string; p_po_id: string }
        Returns: Json
      }
      record_customer_khata_payment: {
        Args: {
          p_amount: number
          p_business_id: string
          p_customer_id: string
          p_notes?: string
          p_payment_mode?: string
        }
        Returns: Json
      }
      rpc_acknowledge_order_alarm: {
        Args: { p_alarm_id: string; p_guest_token: string; p_order_id: string }
        Returns: boolean
      }
      rpc_create_customer_order: {
        Args: {
          p_customer_name?: string
          p_customer_phone?: string
          p_fulfilment_method?: string
          p_items: Json
          p_notes?: string
          p_order_channel?: string
          p_promo_code?: string
          p_store_slug: string
          p_table_id?: string
          p_table_token?: string
        }
        Returns: Json
      }
      rpc_create_store_record: {
        Args: {
          p_admin_email: string
          p_admin_name?: string
          p_admin_password: string
          p_category: string
          p_currency?: string
          p_name: string
          p_phone?: string
          p_plan_id?: string
          p_short_description?: string
          p_slug: string
        }
        Returns: Json
      }
      rpc_get_guest_order: {
        Args: { p_guest_token: string; p_order_id: string }
        Returns: Json
      }
      rpc_get_public_storefront: {
        Args: { p_store_slug: string }
        Returns: Json
      }
      rpc_list_public_stores: {
        Args: { p_category?: string; p_query?: string }
        Returns: {
          business_category: string
          cover_image_url: string
          currency: string
          id: string
          logo_url: string
          name: string
          public_qr_token: string
          short_description: string
          slug: string
          store_type: string
        }[]
      }
      rpc_pos_barcode_product: {
        Args: {
          p_action: string
          p_barcode?: string
          p_product?: Json
          p_session_token: string
        }
        Returns: Json
      }
      rpc_pos_customization: {
        Args: {
          p_action: string
          p_config?: Json
          p_session_token: string
          p_settings?: Json
        }
        Returns: Json
      }
      rpc_pos_get_orders: {
        Args: { p_session_token: string; p_view?: string }
        Returns: Json
      }
      rpc_pos_manage_product: {
        Args: {
          p_action: string
          p_movement_type?: string
          p_notes?: string
          p_product?: Json
          p_product_id?: string
          p_session_token: string
          p_stock_delta?: number
        }
        Returns: Json
      }
      rpc_pos_manage_staff: {
        Args: {
          p_action: string
          p_payload?: Json
          p_session_token: string
          p_staff_id?: string
        }
        Returns: Json
      }
      rpc_pos_manage_tables: {
        Args: {
          p_action: string
          p_capacity?: number
          p_session_token: string
          p_status?: string
          p_table_id?: string
          p_table_name?: string
          p_table_number?: string
        }
        Returns: Json
      }
      rpc_pos_modify_order_items: {
        Args: {
          p_action: string
          p_item_id?: string
          p_order_id: string
          p_product_id?: string
          p_quantity?: number
          p_session_token: string
        }
        Returns: Json
      }
      rpc_pos_process_order_payment: {
        Args: {
          p_cash_tendered?: number
          p_discount_amount?: number
          p_idempotency_key?: string
          p_order_id: string
          p_payment_method: string
          p_reference_id?: string
          p_session_token: string
          p_split_details?: Json
        }
        Returns: Json
      }
      rpc_pos_trigger_order_alarm: {
        Args: {
          p_message?: string
          p_order_id: string
          p_session_token: string
        }
        Returns: Json
      }
      rpc_pos_update_order_status: {
        Args: {
          p_notes?: string
          p_order_id: string
          p_session_token: string
          p_target_status: string
        }
        Returns: Json
      }
      rpc_resolve_table_qr: {
        Args: { p_store_slug: string; p_table_token: string }
        Returns: Json
      }
      rpc_save_guest_push_subscription: {
        Args: {
          p_guest_token: string
          p_order_id: string
          p_subscription: Json
        }
        Returns: boolean
      }
      rpc_store_login: {
        Args: {
          p_identifier: string
          p_remember_days?: number
          p_role_intent?: string
          p_secret: string
          p_store_slug: string
        }
        Returns: Json
      }
      rpc_store_logout: { Args: { p_session_token: string }; Returns: boolean }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
