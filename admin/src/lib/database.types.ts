// Generated from the migrations with `supabase gen types` (see admin/README.md). Do not edit by hand.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      academic_sessions: {
        Row: {
          created_at: string;
          ends_on: string | null;
          id: string;
          is_current: boolean;
          name: string;
          starts_on: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          ends_on?: string | null;
          id?: string;
          is_current?: boolean;
          name: string;
          starts_on?: string | null;
        };
        Update: {
          created_at?: string;
          ends_on?: string | null;
          id?: string;
          is_current?: boolean;
          name?: string;
          starts_on?: string | null;
        };
        Relationships: [];
      };
      app_helplines: {
        Row: { active: boolean; created_at: string; id: string; name: string | null; phone: string; sort_order: number; title: string };
        Insert: { active?: boolean; created_at?: string; id?: string; name?: string | null; phone: string; sort_order?: number; title: string };
        Update: { active?: boolean; created_at?: string; id?: string; name?: string | null; phone?: string; sort_order?: number; title?: string };
        Relationships: [];
      };
      attendance_viewers: {
        Row: { user_id: string; full_name: string; email: string; must_change: boolean; failed_count: number; locked_until: string | null; password_set_at: string; last_login_at: string | null };
        Insert: { user_id?: string; full_name?: string; email?: string; must_change?: boolean; failed_count?: number; locked_until?: string | null; password_set_at?: string; last_login_at?: string | null };
        Update: { user_id?: string; full_name?: string; email?: string; must_change?: boolean; failed_count?: number; locked_until?: string | null; password_set_at?: string; last_login_at?: string | null };
        Relationships: [];
      };
      app_settings: {
        Row: {
          discount_approval_threshold: number;
          gateway_charge_payer: Database["public"]["Enums"]["gateway_charge_payer"];
          gateway_charge_percent: number;
          id: boolean;
          institution_address: string | null;
          institution_logo: string | null;
          moneybag_live: boolean;
          eps_live: boolean;
          online_gateway: string;
          online_payment_enabled: boolean;
          sslcommerz_live: boolean;
          public_site_url: string | null;
          gateway_updated_at: string | null;
          gateway_updated_by: string | null;
          institution_name_bn: string;
          institution_name_en: string | null;
          institution_phone: string | null;
          institution_web: string | null;
          late_fee_amount: number;
          late_fee_enabled: boolean;
          late_fee_grace_days: number;
          late_fee_since: string | null;
          late_fee_tier2_amount: number | null;
          late_fee_tier2_days: number | null;
          cash_book_from: string | null;
          cash_book_opening: number;
          sms_enabled: boolean;
          sms_url_template: string | null;
          sms_method: string;
          sms_sender_id: string | null;
          sms_success_match: string | null;
          sms_country_code: boolean;
          sms_template: string;
          sms_updated_at: string | null;
          sms_updated_by: string | null;
          smtp_confirmed_at: string | null;
          smtp_confirmed_by: string | null;
          idle_lock_cashier_min: number;
          idle_lock_other_min: number;
          max_session_hours: number;
          step_up_enabled: boolean;
          ip_lock_enabled: boolean;
          ip_lock_website: boolean;
          security_updated_at: string | null;
          security_updated_by: string | null;
          daily_refund_approve_limit: number | null;
          daily_cancel_approve_limit: number | null;
          large_discount_alert: number | null;
          office_start: string;
          office_end: string;
          partial_payment_enabled: boolean;
          app_otp_with_password: boolean;
          app_min_version: number;
          app_hide_fees: boolean;
          app_password_login: boolean;
          receipt_footer: string | null;
          receipt_prefix: string;
          require_staff_mfa: boolean;
          updated_at: string;
          updated_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          discount_approval_threshold?: number;
          gateway_charge_payer?: Database["public"]["Enums"]["gateway_charge_payer"];
          gateway_charge_percent?: number;
          id?: boolean;
          institution_address?: string | null;
          institution_logo?: string | null;
          online_payment_enabled?: boolean;
          sslcommerz_live?: boolean;
          public_site_url?: string | null;
          gateway_updated_at?: string | null;
          gateway_updated_by?: string | null;
          institution_name_bn?: string;
          institution_name_en?: string | null;
          institution_phone?: string | null;
          institution_web?: string | null;
          late_fee_amount?: number;
          late_fee_enabled?: boolean;
          late_fee_grace_days?: number;
          late_fee_since?: string | null;
          late_fee_tier2_amount?: number | null;
          late_fee_tier2_days?: number | null;
          partial_payment_enabled?: boolean;
          app_otp_with_password?: boolean;
          app_min_version?: number;
          app_hide_fees?: boolean;
          app_password_login?: boolean;
          receipt_footer?: string | null;
          receipt_prefix?: string;
          require_staff_mfa?: boolean;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          discount_approval_threshold?: number;
          gateway_charge_payer?: Database["public"]["Enums"]["gateway_charge_payer"];
          gateway_charge_percent?: number;
          id?: boolean;
          institution_address?: string | null;
          institution_logo?: string | null;
          online_payment_enabled?: boolean;
          sslcommerz_live?: boolean;
          public_site_url?: string | null;
          gateway_updated_at?: string | null;
          gateway_updated_by?: string | null;
          institution_name_bn?: string;
          institution_name_en?: string | null;
          institution_phone?: string | null;
          institution_web?: string | null;
          late_fee_amount?: number;
          late_fee_enabled?: boolean;
          late_fee_grace_days?: number;
          late_fee_since?: string | null;
          late_fee_tier2_amount?: number | null;
          late_fee_tier2_days?: number | null;
          partial_payment_enabled?: boolean;
          app_otp_with_password?: boolean;
          app_min_version?: number;
          app_hide_fees?: boolean;
          app_password_login?: boolean;
          receipt_footer?: string | null;
          receipt_prefix?: string;
          require_staff_mfa?: boolean;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      approval_messages: {
        Row: {
          approval_id: string;
          author: string;
          body: string;
          created_at: string;
          id: string;
          kind: string;
        };
        ComputedFields: never;
        Insert: {
          approval_id: string;
          author: string;
          body: string;
          created_at?: string;
          id?: string;
          kind: string;
        };
        Update: {
          approval_id?: string;
          author?: string;
          body?: string;
          created_at?: string;
          id?: string;
          kind?: string;
        };
        Relationships: [];
      };
      approvals: {
        Row: {
          amount: number | null;
          approved_amount: number | null;
          decided_at: string | null;
          decided_by: string | null;
          decision_note: string | null;
          entry_id: string | null;
          id: string;
          kind: Database["public"]["Enums"]["approval_kind"];
          payload: NonNullable<Json>;
          question_open: boolean;
          reason: string;
          receipt_id: string | null;
          requested_at: string;
          requested_by: string;
          status: Database["public"]["Enums"]["approval_status"];
          student_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount?: number | null;
          approved_amount?: number | null;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_note?: string | null;
          entry_id?: string | null;
          id?: string;
          kind: Database["public"]["Enums"]["approval_kind"];
          payload?: NonNullable<Json>;
          question_open?: boolean;
          reason: string;
          receipt_id?: string | null;
          requested_at?: string;
          requested_by: string;
          status?: Database["public"]["Enums"]["approval_status"];
          student_id: string;
        };
        Update: {
          amount?: number | null;
          approved_amount?: number | null;
          decided_at?: string | null;
          decided_by?: string | null;
          decision_note?: string | null;
          entry_id?: string | null;
          id?: string;
          kind?: Database["public"]["Enums"]["approval_kind"];
          payload?: NonNullable<Json>;
          question_open?: boolean;
          reason?: string;
          receipt_id?: string | null;
          requested_at?: string;
          requested_by?: string;
          status?: Database["public"]["Enums"]["approval_status"];
          student_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "approvals_entry_id_fkey";
            columns: ["entry_id"];
            isOneToOne: false;
            referencedRelation: "ledger_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "approvals_receipt_id_fkey";
            columns: ["receipt_id"];
            isOneToOne: false;
            referencedRelation: "receipts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "approvals_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "student_balances";
            referencedColumns: ["student_id"];
          },
          {
            foreignKeyName: "approvals_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      audit_log: {
        Row: {
          action: string;
          actor: string | null;
          at: string;
          id: number;
          new_data: Json | null;
          old_data: Json | null;
          row_id: string | null;
          table_name: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          actor?: string | null;
          at?: string;
          id?: never;
          new_data?: Json | null;
          old_data?: Json | null;
          row_id?: string | null;
          table_name?: string | null;
        };
        Update: {
          action?: string;
          actor?: string | null;
          at?: string;
          id?: never;
          new_data?: Json | null;
          old_data?: Json | null;
          row_id?: string | null;
          table_name?: string | null;
        };
        Relationships: [];
      };
      batches: {
        Row: {
          academic_session_id: string | null;
          active: boolean;
          course_id: string;
          created_at: string;
          id: string;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          academic_session_id?: string | null;
          active?: boolean;
          course_id: string;
          created_at?: string;
          id?: string;
          name: string;
        };
        Update: {
          academic_session_id?: string | null;
          active?: boolean;
          course_id?: string;
          created_at?: string;
          id?: string;
          name?: string;
        };
        Relationships: [
          {
            foreignKeyName: "batches_academic_session_id_fkey";
            columns: ["academic_session_id"];
            isOneToOne: false;
            referencedRelation: "academic_sessions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "batches_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
        ];
      };
      campuses: {
        Row: {
          active: boolean;
          address: string | null;
          code: string;
          created_at: string;
          id: string;
          name: string;
          phone: string | null;
        };
        ComputedFields: never;
        Insert: {
          address?: string | null;
          code: string;
          created_at?: string;
          id?: string;
          name: string;
          phone?: string | null;
        };
        Update: {
          active?: boolean;
          address?: string | null;
          name?: string;
          phone?: string | null;
        };
        Relationships: [];
      };
      courses: {
        Row: {
          active: boolean;
          campus_id: string;
          code: string | null;
          created_at: string;
          id: string;
          name: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          campus_id?: string;
          code?: string | null;
          created_at?: string;
          id?: string;
          name: string;
        };
        Update: {
          active?: boolean;
          campus_id?: string;
          code?: string | null;
          created_at?: string;
          id?: string;
          name?: string;
        };
        Relationships: [
          {
            foreignKeyName: "courses_campus_id_fkey";
            columns: ["campus_id"];
            isOneToOne: false;
            referencedRelation: "campuses";
            referencedColumns: ["id"];
          },
        ];
      };
      bank_accounts: {
        Row: {
          account_hint: string | null;
          active: boolean;
          created_at: string;
          id: string;
          name: string;
          sort_order: number;
        };
        Insert: {
          account_hint?: string | null;
          active?: boolean;
          id?: string;
          name: string;
          sort_order?: number;
        };
        Update: {
          account_hint?: string | null;
          active?: boolean;
          name?: string;
          sort_order?: number;
        };
        Relationships: [];
      };
      bank_deposits: {
        Row: {
          account_id: string;
          amount: number;
          cancel_reason: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          client_request_id: string | null;
          created_at: string;
          created_by: string;
          deposit_date: string;
          id: string;
          note: string | null;
          slip_no: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "bank_deposits_account_id_fkey";
            columns: ["account_id"];
            isOneToOne: false;
            referencedRelation: "bank_accounts";
            referencedColumns: ["id"];
          },
        ];
      };
      auth_events: {
        Row: {
          at: string;
          detail: string | null;
          email: string | null;
          id: number;
          ip: string | null;
          kind: string;
          user_agent: string | null;
          user_id: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      integrity_checks: {
        Row: {
          counts: Json;
          id: number;
          ok: boolean;
          problems: Json;
          run_at: string;
          run_by: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      ip_allowlist: {
        Row: {
          cidr: string;
          created_at: string;
          created_by: string;
          id: string;
          label: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      sms_messages: {
        Row: {
          batch_id: string;
          body: string;
          claimed_at: string | null;
          created_at: string;
          created_by: string;
          id: string;
          kind: string;
          parts: number;
          phone: string;
          provider_response: string | null;
          sent_at: string | null;
          status: string;
          student_id: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "sms_messages_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sms_messages_created_by_fkey";
            columns: ["created_by"];
            isOneToOne: false;
            referencedRelation: "staff";
            referencedColumns: ["user_id"];
          },
        ];
      };
      cash_closings: {
        Row: {
          cash_in: number;
          cash_out: number;
          closed_at: string;
          counted: number;
          day: string;
          difference: number;
          expected: number;
          id: string;
          note: string | null;
          notes: Json;
          opening: number;
          papers_checked: number | null;
          papers_total: number | null;
          staff_id: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "cash_closings_staff_id_fkey";
            columns: ["staff_id"];
            isOneToOne: false;
            referencedRelation: "staff";
            referencedColumns: ["user_id"];
          },
        ];
      };
      id_card_design: {
        Row: {
          config: Json;
          id: boolean;
          signature: string | null;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          config?: Json;
          id?: boolean;
          signature?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          config?: Json;
          id?: boolean;
          signature?: string | null;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [];
      };
      discount_rule_uses: {
        Row: {
          amount: number;
          approval_id: string | null;
          created_at: string;
          created_by: string | null;
          id: string;
          request_id: string | null;
          rule_id: string;
          student_id: string;
        };
        ComputedFields: never;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      discount_rules: {
        Row: {
          active: boolean;
          always_approve: boolean;
          created_at: string;
          created_by: string | null;
          fee_head_id: string | null;
          id: string;
          kind: string;
          name: string;
          note: string | null;
          sort_order: number;
          value: number;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          always_approve?: boolean;
          fee_head_id?: string | null;
          kind: string;
          name: string;
          note?: string | null;
          sort_order?: number;
          value: number;
        };
        Update: {
          active?: boolean;
          always_approve?: boolean;
          fee_head_id?: string | null;
          kind?: string;
          name?: string;
          note?: string | null;
          sort_order?: number;
          value?: number;
        };
        Relationships: [
          {
            foreignKeyName: "discount_rules_fee_head_id_fkey";
            columns: ["fee_head_id"];
            isOneToOne: false;
            referencedRelation: "fee_heads";
            referencedColumns: ["id"];
          },
        ];
      };
      fee_heads: {
        Row: {
          active: boolean;
          code: string;
          created_at: string;
          default_amount: number | null;
          id: string;
          name_bn: string;
          name_en: string;
          sort_order: number;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          code: string;
          created_at?: string;
          default_amount?: number | null;
          id?: string;
          name_bn: string;
          name_en: string;
          sort_order?: number;
        };
        Update: {
          active?: boolean;
          code?: string;
          created_at?: string;
          default_amount?: number | null;
          id?: string;
          name_bn?: string;
          name_en?: string;
          sort_order?: number;
        };
        Relationships: [];
      };
      fee_plan_installments: {
        Row: {
          due_offset_days: number | null;
          due_on: string | null;
          fee_plan_id: string;
          id: string;
          label: string;
          seq: number;
        };
        ComputedFields: never;
        Insert: {
          due_offset_days?: number | null;
          due_on?: string | null;
          fee_plan_id: string;
          id?: string;
          label: string;
          seq: number;
        };
        Update: {
          due_offset_days?: number | null;
          due_on?: string | null;
          fee_plan_id?: string;
          id?: string;
          label?: string;
          seq?: number;
        };
        Relationships: [
          {
            foreignKeyName: "fee_plan_installments_fee_plan_id_fkey";
            columns: ["fee_plan_id"];
            isOneToOne: false;
            referencedRelation: "fee_plan_summary";
            referencedColumns: ["fee_plan_id"];
          },
          {
            foreignKeyName: "fee_plan_installments_fee_plan_id_fkey";
            columns: ["fee_plan_id"];
            isOneToOne: false;
            referencedRelation: "fee_plans";
            referencedColumns: ["id"];
          },
        ];
      };
      fee_plan_items: {
        Row: {
          amount: number;
          fee_head_id: string;
          id: string;
          plan_installment_id: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          fee_head_id: string;
          id?: string;
          plan_installment_id: string;
        };
        Update: {
          amount?: number;
          fee_head_id?: string;
          id?: string;
          plan_installment_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "fee_plan_items_fee_head_id_fkey";
            columns: ["fee_head_id"];
            isOneToOne: false;
            referencedRelation: "fee_heads";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fee_plan_items_plan_installment_id_fkey";
            columns: ["plan_installment_id"];
            isOneToOne: false;
            referencedRelation: "fee_plan_installments";
            referencedColumns: ["id"];
          },
        ];
      };
      fee_plan_versions: {
        Row: {
          course_id: string;
          fee_plan_id: string;
          id: string;
          installments: Json;
          name: string;
          saved_at: string;
          saved_by: string | null;
          total: number;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          course_id: string;
          fee_plan_id: string;
          id?: string;
          installments: Json;
          name: string;
          saved_at?: string;
          saved_by?: string | null;
          total: number;
          version: number;
        };
        Update: {
          course_id?: string;
          fee_plan_id?: string;
          id?: string;
          installments?: Json;
          name?: string;
          saved_at?: string;
          saved_by?: string | null;
          total?: number;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "fee_plan_versions_fee_plan_id_fkey";
            columns: ["fee_plan_id"];
            isOneToOne: false;
            referencedRelation: "fee_plans";
            referencedColumns: ["id"];
          },
        ];
      };
      fee_plans: {
        Row: {
          academic_session_id: string | null;
          activated_at: string | null;
          active: boolean;
          course_id: string;
          created_at: string;
          created_by: string | null;
          id: string;
          name: string;
          student_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          academic_session_id?: string | null;
          activated_at?: string | null;
          active?: boolean;
          course_id: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name: string;
        };
        Update: {
          academic_session_id?: string | null;
          activated_at?: string | null;
          active?: boolean;
          course_id?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name?: string;
        };
        Relationships: [
          {
            foreignKeyName: "fee_plans_academic_session_id_fkey";
            columns: ["academic_session_id"];
            isOneToOne: false;
            referencedRelation: "academic_sessions";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "fee_plans_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
        ];
      };
      import_batches: {
        Row: {
          counts: NonNullable<Json>;
          created_at: string;
          created_by: string | null;
          file_name: string;
          id: string;
          source: string;
          status: string;
          undone_at: string | null;
          undone_by: string | null;
        };
        ComputedFields: never;
        Insert: {
          counts?: NonNullable<Json>;
          created_at?: string;
          created_by?: string | null;
          file_name: string;
          id?: string;
          source?: string;
          status?: string;
          undone_at?: string | null;
          undone_by?: string | null;
        };
        Update: {
          counts?: NonNullable<Json>;
          created_at?: string;
          created_by?: string | null;
          file_name?: string;
          id?: string;
          source?: string;
          status?: string;
          undone_at?: string | null;
          undone_by?: string | null;
        };
        Relationships: [];
      };
      import_rows: {
        Row: {
          action: string;
          after_data: Json | null;
          batch_id: string;
          before_data: Json | null;
          id: number;
          problem: string | null;
          row_no: number;
          student_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          action: string;
          after_data?: Json | null;
          batch_id: string;
          before_data?: Json | null;
          id?: never;
          problem?: string | null;
          row_no: number;
          student_id?: string | null;
        };
        Update: {
          action?: string;
          after_data?: Json | null;
          batch_id?: string;
          before_data?: Json | null;
          id?: never;
          problem?: string | null;
          row_no?: number;
          student_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "import_rows_batch_id_fkey";
            columns: ["batch_id"];
            isOneToOne: false;
            referencedRelation: "import_batches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "import_rows_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "student_balances";
            referencedColumns: ["student_id"];
          },
          {
            foreignKeyName: "import_rows_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      ledger_entries: {
        Row: {
          amount: number;
          approval_id: string | null;
          created_at: string;
          created_by: string | null;
          entry_date: string;
          fee_head_id: string;
          id: string;
          import_batch_id: string | null;
          installment_id: string;
          is_reversal: boolean;
          kind: Database["public"]["Enums"]["entry_kind"];
          note: string | null;
          plan_update_id: string | null;
          receipt_id: string | null;
          reverses_id: string | null;
          seq: number;
          signed_amount: number | null;
          student_id: string;
          _assert_reversible: undefined | null;
        };
        ComputedFields: "_assert_reversible";
        Insert: {
          amount: number;
          approval_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          entry_date?: string;
          fee_head_id: string;
          id?: string;
          import_batch_id?: string | null;
          installment_id: string;
          is_reversal?: boolean;
          kind: Database["public"]["Enums"]["entry_kind"];
          note?: string | null;
          receipt_id?: string | null;
          reverses_id?: string | null;
          seq?: never;
          signed_amount?: never;
          student_id: string;
        };
        Update: {
          amount?: number;
          approval_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          entry_date?: string;
          fee_head_id?: string;
          id?: string;
          import_batch_id?: string | null;
          installment_id?: string;
          is_reversal?: boolean;
          kind?: Database["public"]["Enums"]["entry_kind"];
          note?: string | null;
          receipt_id?: string | null;
          reverses_id?: string | null;
          seq?: never;
          signed_amount?: never;
          student_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ledger_entries_approval_id_fkey";
            columns: ["approval_id"];
            isOneToOne: false;
            referencedRelation: "approvals";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ledger_entries_fee_head_id_fkey";
            columns: ["fee_head_id"];
            isOneToOne: false;
            referencedRelation: "fee_heads";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ledger_entries_import_batch_id_fkey";
            columns: ["import_batch_id"];
            isOneToOne: false;
            referencedRelation: "import_batches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ledger_entries_installment_id_student_id_fkey";
            columns: ["installment_id", "student_id"];
            isOneToOne: false;
            referencedRelation: "installment_balances";
            referencedColumns: ["installment_id", "student_id"];
          },
          {
            foreignKeyName: "ledger_entries_installment_id_student_id_fkey";
            columns: ["installment_id", "student_id"];
            isOneToOne: false;
            referencedRelation: "student_installments";
            referencedColumns: ["id", "student_id"];
          },
          {
            foreignKeyName: "ledger_entries_receipt_id_student_id_fkey";
            columns: ["receipt_id", "student_id"];
            isOneToOne: false;
            referencedRelation: "receipts";
            referencedColumns: ["id", "student_id"];
          },
          {
            foreignKeyName: "ledger_entries_reverses_id_fkey";
            columns: ["reverses_id"];
            isOneToOne: true;
            referencedRelation: "ledger_entries";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ledger_entries_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "student_balances";
            referencedColumns: ["student_id"];
          },
          {
            foreignKeyName: "ledger_entries_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      late_fee_charges: {
        Row: {
          amount: number;
          charged_on: string;
          created_at: string;
          entry_id: string;
          installment_id: string;
          student_id: string;
          tier: number;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "late_fee_charges_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      late_fee_exemptions: {
        Row: {
          course_id: string | null;
          created_at: string;
          created_by: string | null;
          discount_rule_id: string | null;
          fee_plan_id: string | null;
          id: string;
          reason: string | null;
          student_id: string | null;
        };
        ComputedFields: never;
        Insert: {
          course_id?: string | null;
          discount_rule_id?: string | null;
          fee_plan_id?: string | null;
          reason?: string | null;
          student_id?: string | null;
        };
        Update: never;
        Relationships: [];
      };
      online_payments: {
        Row: {
          amount: number;
          bank_tran_id: string | null;
          card_type: string | null;
          charge: number;
          checked_at: string | null;
          created_at: string;
          finished_at: string | null;
          gateway: string;
          gateway_session_id: string | null;
          gateway_txn_id: string | null;
          id: string;
          installment_id: string | null;
          mismatch_amount: number | null;
          mismatch_at: string | null;
          mismatch_currency: string | null;
          mismatch_ref: string | null;
          note: string | null;
          other_amount: boolean;
          receipt_id: string | null;
          resolved_at: string | null;
          resolved_by: string | null;
          resolved_note: string | null;
          risk_level: number | null;
          source: string;
          status: Database["public"]["Enums"]["online_payment_status"];
          student_id: string;
          tran_id: string;
          val_id: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "online_payments_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "online_payments_receipt_id_student_id_fkey";
            columns: ["receipt_id", "student_id"];
            isOneToOne: false;
            referencedRelation: "receipts";
            referencedColumns: ["id", "student_id"];
          },
        ];
      };
      pay_links: {
        Row: {
          created_at: string;
          created_by: string | null;
          student_id: string;
          token: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      plan_updates: {
        Row: {
          amount_change: number;
          created_at: string;
          created_by: string | null;
          dates: boolean;
          fee_plan_id: string;
          id: string;
          installments: number;
          mode: string;
          students: number;
          version: number;
        };
        ComputedFields: never;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      former_students: {
        Row: {
          course: string | null;
          created_at: string;
          created_by: string | null;
          due_at: string | null;
          due_by: string | null;
          due_source: string | null;
          due_total: number | null;
          roll: string | null;
          session: string | null;
          student_id: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "former_students_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: true;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      other_amounts: {
        Row: {
          created_at: string;
          created_by: string | null;
          note: string | null;
          once: boolean;
          student_id: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "other_amounts_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: true;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      receipt_items: {
        Row: {
          amount: number;
          line: number;
          list_price: number | null;
          name_bn: string;
          name_en: string;
          receipt_id: string;
          service_id: string | null;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "receipt_items_receipt_id_fkey";
            columns: ["receipt_id"];
            isOneToOne: false;
            referencedRelation: "receipts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "receipt_items_service_id_fkey";
            columns: ["service_id"];
            isOneToOne: false;
            referencedRelation: "services";
            referencedColumns: ["id"];
          },
        ];
      };
      services: {
        Row: {
          active: boolean;
          created_at: string;
          created_by: string | null;
          id: string;
          name_bn: string;
          name_en: string;
          price: number;
          sort_order: number;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      student_cards: {
        Row: {
          id: string;
          issued_at: string;
          issued_by: string | null;
          revoke_note: string | null;
          revoke_reason: string | null;
          revoked_at: string | null;
          revoked_by: string | null;
          serial: number;
          student_id: string;
          token: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "student_cards_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "student_cards_issued_by_fkey";
            columns: ["issued_by"];
            isOneToOne: false;
            referencedRelation: "staff";
            referencedColumns: ["user_id"];
          },
          {
            foreignKeyName: "student_cards_revoked_by_fkey";
            columns: ["revoked_by"];
            isOneToOne: false;
            referencedRelation: "staff";
            referencedColumns: ["user_id"];
          },
        ];
      };
      exams: {
        Row: {
          batch_id: string;
          classes_from: string | null;
          created_at: string;
          created_by: string | null;
          fee: number;
          fee_due_on: string | null;
          id: string;
          min_attendance: number | null;
          name: string;
          need_dues: boolean;
          need_fee: boolean;
          need_photo: boolean;
          opened_at: string | null;
          opened_by: string | null;
          opens_before: number;
          routine_url: string | null;
          starts_on: string;
          status: string;
          subjects: string[];
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      exam_students: {
        Row: {
          allowed_at: string | null;
          allowed_by: string | null;
          allowed_reason: string | null;
          attendance: number | null;
          card_no: number | null;
          card_seen_at: string | null;
          decided_at: string | null;
          decided_by: string | null;
          exam_id: string;
          installment_id: string | null;
          may_sit: boolean | null;
          reason: string | null;
          student_id: string;
          token: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      receipt_paper_checks: {
        Row: {
          checked_at: string;
          checked_by: string;
          how: string;
          receipt_id: string;
        };
        Insert: never;
        Update: never;
        Relationships: [
          {
            foreignKeyName: "receipt_paper_checks_receipt_id_fkey";
            columns: ["receipt_id"];
            isOneToOne: true;
            referencedRelation: "receipts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "receipt_paper_checks_checked_by_fkey";
            columns: ["checked_by"];
            isOneToOne: false;
            referencedRelation: "staff";
            referencedColumns: ["user_id"];
          },
        ];
      };
      receipt_prints: {
        Row: { id: number; printed_at: string; printed_by: string; receipt_id: string };
        ComputedFields: never;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      receipt_series: {
        Row: {
          closed_at: string | null;
          closed_by: string | null;
          id: string;
          note: string | null;
          prefix: string;
          start_no: number;
          start_year: number;
          started_at: string;
          started_by: string | null;
          yearly_reset: boolean;
        };
        ComputedFields: never;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      receipt_template_versions: {
        Row: {
          config: NonNullable<Json>;
          created_at: string;
          created_by: string | null;
          id: string;
          template_id: string;
          version: number;
        };
        ComputedFields: never;
        Insert: {
          config: NonNullable<Json>;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          template_id: string;
          version: number;
        };
        Update: {
          config?: NonNullable<Json>;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          template_id?: string;
          version?: number;
        };
        Relationships: [
          {
            foreignKeyName: "receipt_template_versions_template_id_fkey";
            columns: ["template_id"];
            isOneToOne: false;
            referencedRelation: "receipt_templates";
            referencedColumns: ["id"];
          },
        ];
      };
      receipt_templates: {
        Row: {
          active: boolean;
          campus_id: string | null;
          course_id: string | null;
          created_at: string;
          created_by: string | null;
          id: string;
          is_default: boolean;
          name: string;
          paper: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          campus_id?: string | null;
          course_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_default?: boolean;
          name: string;
          paper?: string;
        };
        Update: {
          active?: boolean;
          campus_id?: string | null;
          course_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          is_default?: boolean;
          name?: string;
          paper?: string;
        };
        Relationships: [
          {
            foreignKeyName: "receipt_templates_campus_id_fkey";
            columns: ["campus_id"];
            isOneToOne: false;
            referencedRelation: "campuses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "receipt_templates_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
        ];
      };
      receipts: {
        Row: {
          amount: number;
          cancel_reason: string | null;
          cancelled_at: string | null;
          cancelled_by: string | null;
          client_request_id: string | null;
          external_receipt_no: string | null;
          gateway_tran_id: string | null;
          id: string;
          import_batch_id: string | null;
          kind: Database["public"]["Enums"]["receipt_kind"];
          method: Database["public"]["Enums"]["payment_method"];
          note: string | null;
          pdf_path: string | null;
          price_approval_id: string | null;
          purpose: string;
          receipt_no: string;
          received_at: string;
          received_by: string | null;
          reference: string | null;
          refund_of: string | null;
          reissued_by: string | null;
          replaces_id: string | null;
          serial_no: number | null;
          serial_year: number | null;
          series_id: string | null;
          student_id: string;
          template_version_id: string | null;
          verify_token: string;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          client_request_id?: string | null;
          external_receipt_no?: string | null;
          gateway_tran_id?: string | null;
          id?: string;
          import_batch_id?: string | null;
          kind: Database["public"]["Enums"]["receipt_kind"];
          method: Database["public"]["Enums"]["payment_method"];
          note?: string | null;
          pdf_path?: string | null;
          price_approval_id?: string | null;
          purpose?: string;
          receipt_no: string;
          received_at?: string;
          received_by?: string | null;
          reference?: string | null;
          refund_of?: string | null;
          student_id: string;
          template_version_id?: string | null;
          verify_token?: string;
        };
        Update: {
          amount?: number;
          cancel_reason?: string | null;
          cancelled_at?: string | null;
          cancelled_by?: string | null;
          client_request_id?: string | null;
          external_receipt_no?: string | null;
          gateway_tran_id?: string | null;
          id?: string;
          import_batch_id?: string | null;
          kind?: Database["public"]["Enums"]["receipt_kind"];
          method?: Database["public"]["Enums"]["payment_method"];
          note?: string | null;
          pdf_path?: string | null;
          price_approval_id?: string | null;
          purpose?: string;
          receipt_no?: string;
          received_at?: string;
          received_by?: string | null;
          reference?: string | null;
          refund_of?: string | null;
          student_id?: string;
          template_version_id?: string | null;
          verify_token?: string;
        };
        Relationships: [
          {
            foreignKeyName: "receipts_replaces_id_fkey";
            columns: ["replaces_id"];
            isOneToOne: true;
            referencedRelation: "receipts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "receipts_import_batch_id_fkey";
            columns: ["import_batch_id"];
            isOneToOne: false;
            referencedRelation: "import_batches";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "receipts_refund_of_fkey";
            columns: ["refund_of"];
            isOneToOne: false;
            referencedRelation: "receipts";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "receipts_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "student_balances";
            referencedColumns: ["student_id"];
          },
          {
            foreignKeyName: "receipts_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "receipts_template_version_id_fkey";
            columns: ["template_version_id"];
            isOneToOne: false;
            referencedRelation: "receipt_template_versions";
            referencedColumns: ["id"];
          },
        ];
      };
      rpc_requests: {
        Row: {
          created_at: string;
          created_by: string | null;
          request_id: string;
          result: Json | null;
          rpc: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          request_id: string;
          result?: Json | null;
          rpc: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          request_id?: string;
          result?: Json | null;
          rpc?: string;
        };
        Relationships: [];
      };
      staff: {
        Row: {
          active: boolean;
          campus_id: string | null;
          created_at: string;
          created_by: string | null;
          full_name: string;
          role: Database["public"]["Enums"]["staff_role"];
          signed_out_at: string | null;
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          campus_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          full_name: string;
          role: Database["public"]["Enums"]["staff_role"];
          user_id: string;
        };
        Update: {
          active?: boolean;
          campus_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          full_name?: string;
          role?: Database["public"]["Enums"]["staff_role"];
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "staff_campus_id_fkey";
            columns: ["campus_id"];
            isOneToOne: false;
            referencedRelation: "campuses";
            referencedColumns: ["id"];
          },
        ];
      };
      student_installments: {
        Row: {
          created_at: string;
          created_by: string | null;
          due_on: string;
          fee_plan_id: string | null;
          id: string;
          label: string;
          seq: number;
          student_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          created_by?: string | null;
          due_on: string;
          fee_plan_id?: string | null;
          id?: string;
          label: string;
          seq: number;
          student_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          due_on?: string;
          fee_plan_id?: string | null;
          id?: string;
          label?: string;
          seq?: number;
          student_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "student_installments_fee_plan_id_fkey";
            columns: ["fee_plan_id"];
            isOneToOne: false;
            referencedRelation: "fee_plan_summary";
            referencedColumns: ["fee_plan_id"];
          },
          {
            foreignKeyName: "student_installments_fee_plan_id_fkey";
            columns: ["fee_plan_id"];
            isOneToOne: false;
            referencedRelation: "fee_plans";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "student_installments_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "student_balances";
            referencedColumns: ["student_id"];
          },
          {
            foreignKeyName: "student_installments_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      student_plan_versions: {
        Row: {
          fee_plan_id: string;
          student_id: string;
          updated_at: string;
          version: number;
        };
        ComputedFields: never;
        Insert: never;
        Update: never;
        Relationships: [];
      };
      students: {
        Row: {
          admitted_on: string | null;
          blood_group: string | null;
          batch_id: string | null;
          campus_id: string;
          course_id: string | null;
          created_at: string;
          created_by: string | null;
          former: boolean;
          full_name: string;
          guardian_name: string | null;
          guardian_phone: string | null;
          id: string;
          import_batch_id: string | null;
          phone: string | null;
          photo_path: string | null;
          status: Database["public"]["Enums"]["student_status"];
          student_code: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          admitted_on?: string | null;
          blood_group?: string | null;
          batch_id?: string | null;
          campus_id?: string;
          course_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          former?: boolean;
          full_name: string;
          guardian_name?: string | null;
          guardian_phone?: string | null;
          id?: string;
          import_batch_id?: string | null;
          phone?: string | null;
          photo_path?: string | null;
          status?: Database["public"]["Enums"]["student_status"];
          student_code: string;
          updated_at?: string;
        };
        Update: {
          admitted_on?: string | null;
          blood_group?: string | null;
          batch_id?: string | null;
          campus_id?: string;
          course_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          former?: boolean;
          full_name?: string;
          guardian_name?: string | null;
          guardian_phone?: string | null;
          id?: string;
          import_batch_id?: string | null;
          phone?: string | null;
          photo_path?: string | null;
          status?: Database["public"]["Enums"]["student_status"];
          student_code?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "students_batch_id_course_id_fkey";
            columns: ["batch_id", "course_id"];
            isOneToOne: false;
            referencedRelation: "batches";
            referencedColumns: ["id", "course_id"];
          },
          {
            foreignKeyName: "students_campus_id_fkey";
            columns: ["campus_id"];
            isOneToOne: false;
            referencedRelation: "campuses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "students_course_id_fkey";
            columns: ["course_id"];
            isOneToOne: false;
            referencedRelation: "courses";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "students_import_batch_id_fkey";
            columns: ["import_batch_id"];
            isOneToOne: false;
            referencedRelation: "import_batches";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      audit_entries: {
        Row: {
          action: string;
          actor: string | null;
          at: string;
          id: number;
          logo_changed: boolean;
          new_data: Json | null;
          old_data: Json | null;
          row_id: string | null;
          signature_changed: boolean;
          table_name: string | null;
        };
        Relationships: [];
      };
      discount_rule_stats: {
        Row: {
          given: number;
          pending: number;
          rule_id: string;
          students: number;
        };
        Relationships: [];
      };
      fee_head_usage: {
        Row: {
          charged: number;
          fee_head_id: string;
          plans: number;
        };
        Relationships: [];
      };
      fee_plan_gaps: {
        Row: {
          batch_id: string | null;
          course_id: string | null;
          full_name: string;
          gap: string;
          student_code: string;
          student_id: string;
        };
        Relationships: [];
      };
      fee_plan_stats: {
        Row: {
          balance: number;
          billed: number;
          fee_plan_id: string;
          overdue: number;
          overdue_students: number;
          paid: number;
          students: number;
        };
        Relationships: [];
      };
      fee_plan_summary: {
        Row: {
          fee_plan_id: string;
          fixed_dates: boolean | null;
          installments: number | null;
          students: number | null;
          total: number | null;
        };
        ComputedFields: never;
        Insert: {
          fee_plan_id?: string | null;
          fixed_dates?: never;
          installments?: never;
          students?: never;
          total?: never;
        };
        Update: {
          fee_plan_id?: string | null;
          fixed_dates?: never;
          installments?: never;
          students?: never;
          total?: never;
        };
        Relationships: [];
      };
      installment_balances: {
        Row: {
          balance: number | null;
          charged: number | null;
          discounted: number | null;
          due_on: string;
          installment_id: string;
          label: string;
          paid: number | null;
          refunded: number | null;
          seq: number;
          status: string | null;
          student_id: string;
        };
        ComputedFields: never;
        Relationships: [
          {
            foreignKeyName: "student_installments_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "student_balances";
            referencedColumns: ["student_id"];
          },
          {
            foreignKeyName: "student_installments_student_id_fkey";
            columns: ["student_id"];
            isOneToOne: false;
            referencedRelation: "students";
            referencedColumns: ["id"];
          },
        ];
      };
      late_fee_recent: {
        Row: {
          charged: number;
          charged_count: number;
          waived: number;
        };
        Relationships: [];
      };
      student_balances: {
        Row: {
          balance: number | null;
          charged: number | null;
          discounted: number | null;
          paid: number | null;
          refunded: number | null;
          student_id: string;
        };
        ComputedFields: never;
        Relationships: [];
      };
      student_fee_plans: {
        Row: {
          fee_plan_id: string;
          student_id: string;
        };
        Relationships: [];
      };
      student_list: {
        Row: {
          admitted_on: string | null;
          balance: number;
          batch_id: string | null;
          blood_group: string | null;
          course_id: string | null;
          fee: number;
          full_name: string;
          id: string;
          has_plan: boolean;
          overdue: boolean;
          paid: number;
          phone: string | null;
          photo_path: string | null;
          plans: Json;
          status: Database["public"]["Enums"]["student_status"];
          student_code: string;
        };
        ComputedFields: never;
        Relationships: [];
      };
    };
    Functions: {
      _apply_discount: {
        Args: {
          p_amount: number;
          p_approval_id: string;
          p_fee_head_id: string;
          p_installment_id: string;
          p_reason: string;
          p_student_id: string;
        };
        Returns: undefined;
      };
      _assert_reversible: {
        Args: {
          e: Omit<
            Database["public"]["Tables"]["ledger_entries"]["Row"],
            Database["public"]["Tables"]["ledger_entries"]["ComputedFields"]
          >;
        };
        Returns: undefined;
      };
      _cancel_receipt: {
        Args: { p_approval_id: string; p_reason: string; p_receipt_id: string };
        Returns: undefined;
      };
      _check_amount: { Args: { p_amount: number }; Returns: undefined };
      _claim_request: {
        Args: { p_request_id: string; p_rpc: string };
        Returns: Json;
      };
      _direct_reductions_recent: {
        Args: { p_student_id: string };
        Returns: number;
      };
      _due_lines: {
        Args: { p_student_id: string };
        Returns: {
          due: number;
          due_on: string;
          fee_head_id: string;
          head_sort: number;
          inst_seq: number;
          installment_id: string;
        }[];
      };
      _finish_request: {
        Args: { p_request_id: string; p_result: Json };
        Returns: Json;
      };
      _lock_student: {
        Args: { p_student_id: string };
        Returns: {
          admitted_on: string | null;
          batch_id: string | null;
          campus_id: string;
          course_id: string | null;
          created_at: string;
          created_by: string | null;
          full_name: string;
          guardian_name: string | null;
          guardian_phone: string | null;
          id: string;
          import_batch_id: string | null;
          phone: string | null;
          photo_path: string | null;
          status: Database["public"]["Enums"]["student_status"];
          student_code: string;
          updated_at: string;
        };
        SetofOptions: {
          from: "*";
          to: "students";
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      _new_approval: {
        Args: {
          p_amount: number;
          p_entry_id?: string;
          p_kind: Database["public"]["Enums"]["approval_kind"];
          p_payload?: Json;
          p_reason: string;
          p_receipt_id?: string;
          p_student_id: string;
        };
        Returns: string;
      };
      _payable: { Args: { p_student_id: string }; Returns: number };
      _payment_replay: {
        Args: {
          p_amount: number;
          p_client_request_id: string;
          p_student_id: string;
        };
        Returns: Json;
      };
      _post: {
        Args: {
          p_amount: number;
          p_approval_id: string;
          p_fee_head_id: string;
          p_installment_id: string;
          p_kind: Database["public"]["Enums"]["entry_kind"];
          p_note: string;
          p_receipt_id: string;
          p_student_id: string;
        };
        Returns: string;
      };
      _refund: {
        Args: {
          p_amount: number;
          p_approval_id: string;
          p_method: Database["public"]["Enums"]["payment_method"];
          p_reason: string;
          p_receipt_id: string;
        };
        Returns: string;
      };
      _refund_lines: {
        Args: { p_receipt_id: string };
        Returns: {
          due_on: string;
          fee_head_id: string;
          head_sort: number;
          inst_seq: number;
          installment_id: string;
          refundable: number;
        }[];
      };
      _require_text: {
        Args: { p_code: string; p_value: string };
        Returns: string;
      };
      _reverse_entry: {
        Args: { p_approval_id: string; p_entry_id: string; p_reason: string };
        Returns: undefined;
      };
      add_batch_charge: {
        Args: {
          p_amount: number;
          p_batch_id: string;
          p_client_request_id?: string;
          p_due_on: string;
          p_fee_head_id: string;
          p_label: string;
          p_note?: string;
        };
        Returns: number;
      };
      add_charge: {
        Args: {
          p_amount: number;
          p_client_request_id?: string;
          p_due_on?: string;
          p_fee_head_id: string;
          p_installment_id?: string;
          p_label?: string;
          p_note?: string;
          p_student_id: string;
        };
        Returns: string;
      };
      apply_plan_update: {
        Args: { p_client_request_id?: string; p_dates?: boolean; p_fee_plan_id: string; p_ids: string[]; p_mode?: string };
        Returns: Json;
      };
      assign_fee_plan: {
        Args: {
          p_fee_plan_id: string;
          p_start_on?: string;
          p_student_id: string;
        };
        Returns: number;
      };
      assign_fee_plan_batch: {
        Args: {
          p_batch_id: string;
          p_client_request_id?: string;
          p_fee_plan_id: string;
          p_start_on?: string;
        };
        Returns: Json;
      };
      bulk_add_charge: {
        Args: { p_ids: string[]; p_fee_head_id: string; p_amount: number; p_label: string; p_due_on: string; p_note?: string; p_client_request_id?: string };
        Returns: Json;
      };
      bulk_assign_fee_plan: { Args: { p_ids: string[]; p_fee_plan_id: string; p_start_on?: string; p_client_request_id?: string }; Returns: Json };
      bulk_give_rule_discount: {
        Args: { p_client_request_id?: string; p_ids: string[]; p_rule_id: string };
        Returns: Json;
      };
      bulk_set_batch: { Args: { p_ids: string[]; p_batch_id: string; p_client_request_id?: string }; Returns: Json };
      bulk_set_status: {
        Args: { p_ids: string[]; p_status: Database["public"]["Enums"]["student_status"]; p_client_request_id?: string };
        Returns: Json;
      };
      check_receipt_paper: { Args: { p_token?: string; p_receipt_id?: string }; Returns: Json };
      ensure_student_cards: { Args: { p_ids: string[] }; Returns: { student_id: string; serial: number; token: string }[] };
      revoke_student_card: { Args: { p_student_id: string; p_reason: string; p_note?: string }; Returns: number | null };
      uncheck_receipt_paper: { Args: { p_receipt_id: string }; Returns: boolean };
      save_exam: { Args: { p_id: string | null; p_exam: Json }; Returns: string };
      refresh_exam_list: { Args: { p_exam_id: string; p_attendance?: Json }; Returns: Json };
      decide_exam_students: { Args: { p_exam_id: string; p_student_ids: string[]; p_may_sit: boolean | null; p_reason?: string }; Returns: number };
      accept_exam_suggestions: { Args: { p_exam_id: string }; Returns: number };
      open_exam: { Args: { p_exam_id: string }; Returns: Json };
      close_exam: { Args: { p_exam_id: string; p_closed?: boolean }; Returns: undefined };
      delete_exam: { Args: { p_exam_id: string }; Returns: undefined };
      allow_exam_card: { Args: { p_exam_id: string; p_student_id: string; p_reason: string | null }; Returns: undefined };
      exam_list: { Args: Record<PropertyKey, never>; Returns: Json };
      exam_sheet: { Args: { p_exam_id: string }; Returns: Json };
      verify_exam_card: { Args: { p_token: string }; Returns: Json };
      verify_card: {
        Args: { p_token: string };
        Returns: { status: string; student_name: string; course: string | null; serial: number; issued_on: string; revoked_on: string | null }[];
      };
      close_cash: { Args: { p_opening: number; p_notes: Json; p_note?: string }; Returns: Json };
      record_bank_deposit: {
        Args: {
          p_account_id: string;
          p_deposit_date: string;
          p_amount: number;
          p_slip_no?: string;
          p_note?: string;
          p_client_request_id?: string;
        };
        Returns: Json;
      };
      cancel_bank_deposit: { Args: { p_id: string; p_reason: string }; Returns: undefined };
      set_cash_book_start: { Args: { p_from: string | null; p_opening: number }; Returns: undefined };
      cash_book: { Args: { p_from: string; p_to: string }; Returns: Json };
      save_sms_settings: {
        Args: {
          p_enabled: boolean;
          p_url_template: string | null;
          p_method: string;
          p_sender_id: string | null;
          p_success_match: string | null;
          p_country_code: boolean;
          p_template: string;
          p_api_key?: string;
        };
        Returns: undefined;
      };
      sms_settings_status: { Args: Record<PropertyKey, never>; Returns: Json };
      queue_due_reminders: { Args: { p_student_ids: string[]; p_template?: string; p_client_request_id?: string }; Returns: Json };
      queue_test_sms: { Args: { p_phone: string; p_body: string }; Returns: string };
      sms_batch_allowed: { Args: { p_batch_id: string }; Returns: boolean };
      sms_batch_left: { Args: { p_batch_id: string }; Returns: Json };
      sms_retry: { Args: { p_batch_id: string }; Returns: number };
      set_smtp_confirmed: { Args: { p_done: boolean }; Returns: undefined };
      record_auth_event: {
        Args: { p_kind: string; p_email: string | null; p_user: string | null; p_ip: string | null; p_user_agent: string | null; p_detail?: string | null };
        Returns: undefined;
      };
      auth_lockout: { Args: { p_email: string | null; p_user: string | null; p_ip: string | null }; Returns: string | null };
      staff_session_check: { Args: { p_ip?: string | null; p_user_agent?: string | null }; Returns: Json };
      lms_trainees: { Args: Record<PropertyKey, never>; Returns: Json };
      lock_my_session: { Args: Record<PropertyKey, never>; Returns: undefined };
      unlock_my_session: { Args: Record<PropertyKey, never>; Returns: boolean };
      sign_out_staff: { Args: { p_user: string }; Returns: undefined };
      save_money_limits: {
        Args: {
          p_refund_limit: number | null;
          p_cancel_limit: number | null;
          p_large_discount: number | null;
          p_office_start: string;
          p_office_end: string;
        };
        Returns: undefined;
      };
      approve_session: {
        Args: { p_session: string; p_user: string; p_ip?: string | null; p_emergency?: boolean };
        Returns: boolean;
      };
      run_integrity_check: { Args: { p_by?: string | null }; Returns: Json };
      cancel_receipt_now: {
        Args: { p_receipt_id: string; p_reason: string; p_client_request_id?: string | null };
        Returns: Json;
      };
      check_integrity_now: { Args: Record<PropertyKey, never>; Returns: Json };
      log_receipt_print: { Args: { p_receipt_id: string }; Returns: number };
      start_receipt_series: { Args: { p_prefix: string; p_start: number; p_yearly: boolean; p_note: string }; Returns: Json };
      receipt_series_overview: {
        Args: Record<PropertyKey, never>;
        Returns: {
          series_id: string;
          prefix: string;
          yearly_reset: boolean;
          start_no: number;
          note: string | null;
          started_at: string;
          started_by: string | null;
          closed_at: string | null;
          year: number;
          first_no: number;
          last_no: number;
          first_text: string;
          last_text: string;
          issued: number;
          cancelled: number;
          live_amount: number;
          cancelled_amount: number;
          missing: number;
        }[];
      };
      receipt_gaps: {
        Args: { p_series_id: string; p_year: number };
        Returns: { from_no: number; to_no: number; from_text: string; to_text: string }[];
      };
      reissue_receipt: {
        Args: {
          p_receipt_id: string;
          p_reason: string | null;
          p_student_id: string;
          p_amount: number;
          p_method: Database["public"]["Enums"]["payment_method"];
          p_reference?: string | null;
          p_note?: string | null;
          p_client_request_id?: string | null;
        };
        Returns: Json;
      };
      suspicious_activity: { Args: Record<PropertyKey, never>; Returns: Json };
      save_security_settings: { Args: { p_idle_cashier: number; p_idle_other: number; p_max_hours: number; p_step_up: boolean }; Returns: undefined };
      add_allowed_ip: { Args: { p_cidr: string; p_label: string }; Returns: string };
      remove_allowed_ip: { Args: { p_id: string; p_current_ip: string | null }; Returns: undefined };
      set_ip_lock_website: { Args: { p_enabled: boolean }; Returns: undefined };
      set_ip_lock: { Args: { p_enabled: boolean; p_current_ip: string | null }; Returns: undefined };
      ip_gate: { Args: { p_ip: string | null; p_path?: string | null }; Returns: boolean };
      security_overview: { Args: Record<PropertyKey, never>; Returns: Json };
      current_staff_role: {
        Args: Record<PropertyKey, never>;
        Returns: Database["public"]["Enums"]["staff_role"];
      };
      answer_approval: { Args: { p_approval_id: string; p_answer: string }; Returns: undefined };
      ask_approval: { Args: { p_approval_id: string; p_question: string }; Returns: undefined };
      decide_approval: {
        Args: { p_approval_id: string; p_approve: boolean; p_note?: string; p_amount?: number };
        Returns: Json;
      };
      default_campus_id: { Args: Record<PropertyKey, never>; Returns: string };
      gateway_settings_status: { Args: Record<PropertyKey, never>; Returns: Json };
      give_discount: {
        Args: {
          p_amount: number;
          p_client_request_id?: string;
          p_fee_head_id?: string;
          p_installment_id?: string;
          p_reason: string;
          p_student_id: string;
        };
        Returns: Json;
      };
      give_rule_discount: {
        Args: {
          p_amount: number;
          p_client_request_id?: string;
          p_note?: string;
          p_rule_id: string;
          p_student_id: string;
        };
        Returns: Json;
      };
      has_staff_role: {
        Args: { roles: Database["public"]["Enums"]["staff_role"][] };
        Returns: boolean;
      };
      import_students: {
        Args: {
          p_client_request_id?: string;
          p_file_name: string;
          p_rows: Json;
          p_skipped?: Json;
        };
        Returns: Json;
      };
      institution_profile: { Args: Record<PropertyKey, never>; Returns: Json };
      is_staff: { Args: Record<PropertyKey, never>; Returns: boolean };
      late_fee_preview: {
        Args: Record<PropertyKey, never>;
        Returns: {
          amount: number;
          due_on: string;
          exempt: string | null;
          full_name: string;
          installment_id: string;
          label: string;
          student_code: string;
          student_id: string;
          tier: number;
        }[];
      };
      log_staff_security: { Args: { p_user: string; p_event: string }; Returns: undefined };
      my_cash_today: { Args: Record<PropertyKey, never>; Returns: Json };
      my_student_ids: { Args: Record<PropertyKey, never>; Returns: string[] };
      normalize_bd_phone: { Args: { p: string }; Returns: string };
      pay_link_info: { Args: { p_token: string }; Returns: Json };
      pay_link_result: { Args: { p_token: string; p_tran_id: string }; Returns: Json };
      plan_update_preview: {
        Args: { p_dates?: boolean; p_fee_plan_id: string; p_mode?: string };
        Returns: {
          amount_change: number;
          changes: number;
          full_name: string;
          reason: string | null;
          skipped: number;
          student_code: string;
          student_id: string;
        }[];
      };
      record_payment: {
        Args: {
          p_amount: number;
          p_client_request_id?: string;
          p_installment_id?: string;
          p_method: Database["public"]["Enums"]["payment_method"];
          p_note?: string;
          p_reference?: string;
          p_student_id: string;
        };
        Returns: Json;
      };
      report_collection: {
        Args: { p_from: string; p_to: string };
        Returns: Json;
      };
      course_overview: {
        Args: Record<PropertyKey, never>;
        Returns: {
          active: number;
          batch_id: string | null;
          collected_month: number;
          course_id: string | null;
          due: number;
          fee: number;
          overdue: number;
          paid: number;
          students: number;
        }[];
      };
      report_insights: {
        Args: { p_from: string; p_to: string };
        Returns: Json;
      };
      report_dues: {
        Args: {
          p_batch_id?: string;
          p_course_id?: string;
          p_overdue_only?: boolean;
        };
        Returns: Json;
      };
      request_receipt_cancel: {
        Args: {
          p_client_request_id?: string;
          p_reason: string;
          p_receipt_id: string;
        };
        Returns: string;
      };
      request_refund: {
        Args: {
          p_amount: number;
          p_client_request_id?: string;
          p_method: Database["public"]["Enums"]["payment_method"];
          p_reason: string;
          p_receipt_id: string;
        };
        Returns: string;
      };
      require_staff_role: {
        Args: { roles: Database["public"]["Enums"]["staff_role"][] };
        Returns: Database["public"]["Enums"]["staff_role"];
      };
      reverse_entry: {
        Args: {
          p_client_request_id?: string;
          p_entry_id: string;
          p_reason: string;
        };
        Returns: Json;
      };
      save_eps_settings: {
        Args: { p_live: boolean; p_merchant_id?: string; p_store_id?: string; p_username?: string; p_password?: string; p_hash_key?: string };
        Returns: undefined;
      };
      save_payment_gateway: {
        Args: {
          p_gateway: string;
          p_enabled: boolean;
          p_site_url: string;
          p_sslcommerz_live: boolean;
          p_moneybag_live: boolean;
          p_store_id?: string;
          p_store_password?: string;
          p_moneybag_api_key?: string;
          p_moneybag_webhook_secret?: string;
        };
        Returns: Json;
      };
      online_payments_overview: {
        Args: { p_from?: string; p_to?: string };
        Returns: Json;
      };
      resolve_online_mismatch: {
        Args: { p_id: string; p_note: string };
        Returns: undefined;
      };
      online_payment_recheck_allowed: {
        Args: { p_tran_id: string };
        Returns: boolean;
      };
      save_gateway_settings: {
        Args: { p_enabled: boolean; p_live: boolean; p_site_url: string; p_store_id?: string; p_store_password?: string };
        Returns: Json;
      };
      save_receipt_template: {
        Args: { p_template_id: string | null; p_name: string; p_course_id: string | null; p_is_default: boolean; p_config: Json };
        Returns: Json;
      };
      reorder_fee_heads: {
        Args: {
          p_ids: string[];
        };
        Returns: undefined;
      };
      save_student_plan: {
        Args: {
          p_base_plan_id: string;
          p_client_request_id?: string;
          p_installments: Json;
          p_reason: string;
          p_start_on?: string;
          p_student_id: string;
        };
        Returns: Json;
      };
      save_fee_plan: {
        Args: {
          p_course_id: string;
          p_draft?: boolean;
          p_fee_plan_id?: string;
          p_installments: Json;
          p_name: string;
        };
        Returns: string;
      };
      staff_batch_dues: {
        Args: Record<PropertyKey, never>;
        Returns: {
          batch_id: string;
          batch_name: string;
          course_id: string;
          course_name: string;
          due_amount: number;
          overdue_amount: number;
          students_due: number;
        }[];
      };
      app_helplines: { Args: Record<PropertyKey, never>; Returns: Json };
      staff_attendance_status: { Args: Record<PropertyKey, never>; Returns: Json };
      staff_attendance_viewer_saved: { Args: { p_user_id: string; p_name: string; p_email: string }; Returns: string | null };
      staff_attendance_device_key: { Args: { p_key_hash: string }; Returns: undefined };
      app_login_overview: { Args: Record<PropertyKey, never>; Returns: Json };
      staff_app_login: { Args: { p_student_id: string }; Returns: Json };
      staff_app_login_enable: { Args: { p_student_id: string; p_enabled: boolean }; Returns: undefined };
      staff_app_login_saved: { Args: { p_student_id: string; p_user_id: string }; Returns: undefined };
      staff_app_login_target: { Args: { p_student_id: string }; Returns: Json };
      staff_app_login_unlock: { Args: { p_student_id: string }; Returns: undefined };
      staff_batch_app_logins: {
        Args: { p_batch_id: string };
        Returns: {
          student_id: string;
          student_code: string;
          full_name: string;
          has_login: boolean;
          enabled: boolean;
          must_change: boolean;
          locked_until: string | null;
          last_login_at: string | null;
        }[];
      };
      staff_daily_collections: {
        Args: { p_days?: number };
        Returns: { day: string; amount: number; online: number; receipts: number }[];
      };
      staff_dashboard: { Args: Record<PropertyKey, never>; Returns: Json };
      former_due_left: { Args: { p_student_id: string }; Returns: number | null };
      open_price_approvals: { Args: { p_student_id: string }; Returns: Json };
      request_service_price: { Args: { p_student_id: string; p_items: Json; p_reason: string; p_client_request_id?: string }; Returns: string };
      correct_former_student: {
        Args: { p_student_id: string; p_name: string; p_phone: string; p_roll?: string; p_course?: string; p_session?: string; p_another?: boolean };
        Returns: undefined;
      };
      save_former_student: {
        Args: { p_name: string; p_phone: string; p_roll?: string; p_course?: string; p_session?: string; p_another?: boolean; p_client_request_id?: string };
        Returns: string;
      };
      save_service: { Args: { p_id: string | null; p_name_bn: string; p_name_en: string; p_price: number; p_active?: boolean; p_sort_order?: number }; Returns: string };
      set_former_due: { Args: { p_student_id: string; p_total: number; p_source: string }; Returns: number };
      set_other_amount: { Args: { p_student_id: string; p_allow: boolean; p_once?: boolean; p_note?: string }; Returns: undefined };
      take_old_due: {
        Args: { p_student_id: string; p_amount: number; p_method: Database["public"]["Enums"]["payment_method"]; p_reference?: string; p_note?: string; p_client_request_id?: string };
        Returns: Json;
      };
      take_service_payment: {
        Args: {
          p_student_id: string;
          p_items: Json;
          p_method: Database["public"]["Enums"]["payment_method"];
          p_reference?: string;
          p_note?: string;
          p_approval_id?: string;
          p_client_request_id?: string;
        };
        Returns: Json;
      };
      staff_pay_link: { Args: { p_student_id: string; p_renew?: boolean }; Returns: string };
      today_dhaka: { Args: Record<PropertyKey, never>; Returns: string };
      verify_receipt: {
        Args: { p_token: string };
        Returns: {
          amount: number;
          cancelled: boolean;
          issued_on: string;
          kind: Database["public"]["Enums"]["receipt_kind"];
          receipt_no: string;
          refunded_amount: number;
          student_name: string;
          purpose: string;
        }[];
      };
      withdraw_approval: {
        Args: { p_approval_id: string };
        Returns: undefined;
      };
    };
    Enums: {
      approval_kind: "discount" | "refund" | "cancel_receipt" | "reverse_entry" | "student_plan" | "service_price";
      approval_status: "pending" | "approved" | "rejected" | "withdrawn";
      entry_kind: "charge" | "discount" | "payment" | "refund";
      gateway_charge_payer: "institute" | "student";
      online_payment_status: "started" | "paid" | "failed" | "cancelled";
      payment_method:
        | "cash"
        | "bank"
        | "bkash"
        | "nagad"
        | "rocket"
        | "card"
        | "online"
        | "other";
      receipt_kind: "payment" | "refund";
      staff_role: "super_admin" | "accounts" | "cashier" | "viewer";
      student_status: "active" | "completed" | "dropped" | "archived";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {
      approval_kind: ["discount", "refund", "cancel_receipt", "reverse_entry", "student_plan", "service_price"],
      approval_status: ["pending", "approved", "rejected", "withdrawn"],
      entry_kind: ["charge", "discount", "payment", "refund"],
      gateway_charge_payer: ["institute", "student"],
      online_payment_status: ["started", "paid", "failed", "cancelled"],
      payment_method: [
        "cash",
        "bank",
        "bkash",
        "nagad",
        "rocket",
        "card",
        "online",
        "other",
      ],
      receipt_kind: ["payment", "refund"],
      staff_role: ["super_admin", "accounts", "cashier", "viewer"],
      student_status: ["active", "completed", "dropped", "archived"],
    },
  },
} as const;
