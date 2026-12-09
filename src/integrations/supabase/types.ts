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
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      app_settings: {
        Row: {
          key: string
          updated_at: string
          value: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          key: string
          updated_at?: string
          value: NonNullable<Json>
        }
        Update: {
          key?: string
          updated_at?: string
          value?: NonNullable<Json>
        }
        Relationships: []
      }
      builds: {
        Row: {
          build_mode: string
          changes: NonNullable<Json>
          credits_charged: number
          error: string | null
          events: NonNullable<Json>
          finished_at: string | null
          heartbeat_at: string
          id: string
          input_tokens: number
          kind: string
          message_id: string | null
          model: string
          model_slug: string | null
          output_tokens: number
          progress: NonNullable<Json>
          project_id: string
          prompt: string
          started_at: string
          status: string
          summary: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          build_mode: string
          changes?: NonNullable<Json>
          credits_charged?: number
          error?: string | null
          events?: NonNullable<Json>
          finished_at?: string | null
          heartbeat_at?: string
          id?: string
          input_tokens?: number
          kind?: string
          message_id?: string | null
          model: string
          model_slug?: string | null
          output_tokens?: number
          progress?: NonNullable<Json>
          project_id: string
          prompt: string
          started_at?: string
          status?: string
          summary?: string | null
          user_id: string
        }
        Update: {
          build_mode?: string
          changes?: NonNullable<Json>
          credits_charged?: number
          error?: string | null
          events?: NonNullable<Json>
          finished_at?: string | null
          heartbeat_at?: string
          id?: string
          input_tokens?: number
          kind?: string
          message_id?: string | null
          model?: string
          model_slug?: string | null
          output_tokens?: number
          progress?: NonNullable<Json>
          project_id?: string
          prompt?: string
          started_at?: string
          status?: string
          summary?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "builds_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      connector_commands: {
        Row: {
          created_at: string
          finished_at: string | null
          id: string
          kind: string
          project_id: string
          result: string | null
          script: string
          status: string
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          finished_at?: string | null
          id?: string
          kind: string
          project_id: string
          result?: string | null
          script: string
          status?: string
          title: string
          user_id?: string
        }
        Update: {
          created_at?: string
          finished_at?: string | null
          id?: string
          kind?: string
          project_id?: string
          result?: string | null
          script?: string
          status?: string
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "connector_commands_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      connector_tokens: {
        Row: {
          created_at: string
          id: string
          kind: string
          last_seen_at: string | null
          token_hash: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          kind: string
          last_seen_at?: string | null
          token_hash: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          kind?: string
          last_seen_at?: string | null
          token_hash?: string
          user_id?: string
        }
        Relationships: []
      }
      credit_accounts: {
        Row: {
          balance: number
          created_at: string
          last_daily_bonus: string | null
          last_monthly_grant: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          balance?: number
          created_at?: string
          last_daily_bonus?: string | null
          last_monthly_grant?: string | null
          user_id: string
        }
        Update: {
          balance?: number
          created_at?: string
          last_daily_bonus?: string | null
          last_monthly_grant?: string | null
          user_id?: string
        }
        Relationships: []
      }
      credit_transactions: {
        Row: {
          amount: number
          balance_after: number
          created_at: string
          description: string
          id: string
          kind: string
          project_id: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          balance_after: number
          created_at?: string
          description?: string
          id?: string
          kind: string
          project_id?: string | null
          user_id: string
        }
        Update: {
          amount?: number
          balance_after?: number
          created_at?: string
          description?: string
          id?: string
          kind?: string
          project_id?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "credit_transactions_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      domains: {
        Row: {
          created_at: string
          fee: number
          fee_status: string
          hostname: string
          id: string
          project_id: string
          status: string
          user_id: string
          verified_at: string | null
          verify_token: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          fee?: number
          fee_status?: string
          hostname: string
          id?: string
          project_id: string
          status?: string
          user_id: string
          verified_at?: string | null
          verify_token: string
        }
        Update: {
          created_at?: string
          fee?: number
          fee_status?: string
          hostname?: string
          id?: string
          project_id?: string
          status?: string
          user_id?: string
          verified_at?: string | null
          verify_token?: string
        }
        Relationships: [
          {
            foreignKeyName: "domains_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      notifications: {
        Row: {
          body: string
          created_at: string
          id: string
          kind: string
          project_id: string | null
          read_at: string | null
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          body?: string
          created_at?: string
          id?: string
          kind: string
          project_id?: string | null
          read_at?: string | null
          title: string
          user_id: string
        }
        Update: {
          body?: string
          created_at?: string
          id?: string
          kind?: string
          project_id?: string | null
          read_at?: string | null
          title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "notifications_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      plans: {
        Row: {
          active: boolean
          astra_enabled: boolean
          connectors: boolean
          daily_credits: number
          features: NonNullable<Json>
          gemini_slug: string
          id: string
          max_project_kb: number
          model_label: string
          models: string[]
          monthly_credits: number
          monthly_token_limit: number
          name: string
          normal_price_monthly: number | null
          price_monthly: number
          price_yearly: number | null
          priority: number
          promo_label: string | null
          sort: number
          tagline: string
          updated_at: string
          watermark: boolean
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          astra_enabled?: boolean
          connectors?: boolean
          daily_credits?: number
          features?: NonNullable<Json>
          gemini_slug?: string
          id: string
          max_project_kb?: number
          model_label?: string
          models?: string[]
          monthly_credits?: number
          monthly_token_limit?: number
          name: string
          normal_price_monthly?: number | null
          price_monthly?: number
          price_yearly?: number | null
          priority?: number
          promo_label?: string | null
          sort?: number
          tagline?: string
          updated_at?: string
          watermark?: boolean
        }
        Update: {
          active?: boolean
          astra_enabled?: boolean
          connectors?: boolean
          daily_credits?: number
          features?: NonNullable<Json>
          gemini_slug?: string
          id?: string
          max_project_kb?: number
          model_label?: string
          models?: string[]
          monthly_credits?: number
          monthly_token_limit?: number
          name?: string
          normal_price_monthly?: number | null
          price_monthly?: number
          price_yearly?: number | null
          priority?: number
          promo_label?: string | null
          sort?: number
          tagline?: string
          updated_at?: string
          watermark?: boolean
        }
        Relationships: []
      }
      project_assets: {
        Row: {
          created_at: string
          id: string
          mime: string
          name: string
          project_id: string
          size: number
          storage_path: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          mime?: string
          name: string
          project_id: string
          size?: number
          storage_path: string
          user_id?: string
        }
        Update: {
          created_at?: string
          id?: string
          mime?: string
          name?: string
          project_id?: string
          size?: number
          storage_path?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_assets_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_files: {
        Row: {
          content: string
          id: string
          path: string
          project_id: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          content?: string
          id?: string
          path: string
          project_id: string
          updated_at?: string
          user_id?: string
        }
        Update: {
          content?: string
          id?: string
          path?: string
          project_id?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_files_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      project_messages: {
        Row: {
          attachments: NonNullable<Json>
          build_id: string | null
          content: string
          created_at: string
          id: string
          project_id: string
          role: string
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          attachments?: NonNullable<Json>
          build_id?: string | null
          content?: string
          created_at?: string
          id?: string
          project_id: string
          role: string
          status?: string
          user_id: string
        }
        Update: {
          attachments?: NonNullable<Json>
          build_id?: string | null
          content?: string
          created_at?: string
          id?: string
          project_id?: string
          role?: string
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "project_messages_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: false
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      projects: {
        Row: {
          build_mode: string
          category: string
          created_at: string
          description: string
          id: string
          model: string
          name: string
          prompt: string
          status: string
          tool_id: string
          updated_at: string
          user_id: string
          worker_heartbeat: string | null
          worker_id: string | null
        }
        ComputedFields: never
        Insert: {
          build_mode: string
          category: string
          created_at?: string
          description?: string
          id?: string
          model: string
          name: string
          prompt?: string
          status?: string
          tool_id: string
          updated_at?: string
          user_id?: string
          worker_heartbeat?: string | null
          worker_id?: string | null
        }
        Update: {
          build_mode?: string
          category?: string
          created_at?: string
          description?: string
          id?: string
          model?: string
          name?: string
          prompt?: string
          status?: string
          tool_id?: string
          updated_at?: string
          user_id?: string
          worker_heartbeat?: string | null
          worker_id?: string | null
        }
        Relationships: []
      }
      publications: {
        Row: {
          doc: string
          kind: string
          project_id: string
          published_at: string
          slug: string
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          doc: string
          kind?: string
          project_id: string
          published_at?: string
          slug: string
          title?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          doc?: string
          kind?: string
          project_id?: string
          published_at?: string
          slug?: string
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "publications_project_id_fkey"
            columns: ["project_id"]
            isOneToOne: true
            referencedRelation: "projects"
            referencedColumns: ["id"]
          },
        ]
      }
      subscriptions: {
        Row: {
          billing_interval: string
          created_at: string
          current_period_end: string
          plan_id: string
          source: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          billing_interval?: string
          created_at?: string
          current_period_end: string
          plan_id: string
          source?: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          billing_interval?: string
          created_at?: string
          current_period_end?: string
          plan_id?: string
          source?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "subscriptions_plan_id_fkey"
            columns: ["plan_id"]
            isOneToOne: false
            referencedRelation: "plans"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      apply_credit_delta: {
        Args: {
          _amount: number
          _description: string
          _kind: string
          _project_id: string
          _user_id: string
        }
        Returns: number
      }
      claim_daily_bonus: { Args: Record<PropertyKey, never>; Returns: number }
      claim_plan_credits: { Args: Record<PropertyKey, never>; Returns: number }
      effective_plan: { Args: { _user_id: string }; Returns: string }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
    }
    Enums: {
      app_role: "owner" | "admin" | "user"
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
    Enums: {
      app_role: ["owner", "admin", "user"],
    },
  },
} as const
