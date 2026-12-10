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
      ai_briefings: {
        Row: {
          created_at: string | null
          headline: string
          id: string
          kind: string
          payload: NonNullable<Json>
          scenario_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          headline: string
          id?: string
          kind?: string
          payload: NonNullable<Json>
          scenario_id: string
          user_id: string
        }
        Update: {
          created_at?: string | null
          headline?: string
          id?: string
          kind?: string
          payload?: NonNullable<Json>
          scenario_id?: string
          user_id?: string
        }
        Relationships: []
      }
      commander_drills: {
        Row: {
          constraints: NonNullable<Json>
          correct_points: Json | null
          created_at: string | null
          dilemma_prompt: string
          evaluated_at: string | null
          expected_points: NonNullable<Json>
          feedback: string | null
          id: string
          improved_response: string | null
          missing_points: Json | null
          result_tier: string | null
          scenario_id: string
          score: number | null
          status: string
          title: string
          user_id: string
          user_response: string | null
        }
        ComputedFields: never
        Insert: {
          constraints: NonNullable<Json>
          correct_points?: Json | null
          created_at?: string | null
          dilemma_prompt: string
          evaluated_at?: string | null
          expected_points: NonNullable<Json>
          feedback?: string | null
          id?: string
          improved_response?: string | null
          missing_points?: Json | null
          result_tier?: string | null
          scenario_id: string
          score?: number | null
          status?: string
          title: string
          user_id: string
          user_response?: string | null
        }
        Update: {
          constraints?: NonNullable<Json>
          correct_points?: Json | null
          created_at?: string | null
          dilemma_prompt?: string
          evaluated_at?: string | null
          expected_points?: NonNullable<Json>
          feedback?: string | null
          id?: string
          improved_response?: string | null
          missing_points?: Json | null
          result_tier?: string | null
          scenario_id?: string
          score?: number | null
          status?: string
          title?: string
          user_id?: string
          user_response?: string | null
        }
        Relationships: []
      }
      demo_access_codes: {
        Row: {
          code_hash: string
          code_prefix: string
          created_at: string
          created_by: string
          created_by_email: string
          created_by_rank: string
          expires_at: string
          id: string
          label: string
          max_uses: number
          revoked: boolean
          uses_count: number
        }
        ComputedFields: never
        Insert: {
          code_hash: string
          code_prefix: string
          created_at?: string
          created_by: string
          created_by_email: string
          created_by_rank: string
          expires_at: string
          id?: string
          label?: string
          max_uses?: number
          revoked?: boolean
          uses_count?: number
        }
        Update: {
          code_hash?: string
          code_prefix?: string
          created_at?: string
          created_by?: string
          created_by_email?: string
          created_by_rank?: string
          expires_at?: string
          id?: string
          label?: string
          max_uses?: number
          revoked?: boolean
          uses_count?: number
        }
        Relationships: []
      }
      mission_notes: {
        Row: {
          created_at: string | null
          id: string
          note_text: string
          note_type: string | null
          scenario_id: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          id?: string
          note_text: string
          note_type?: string | null
          scenario_id: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          created_at?: string | null
          id?: string
          note_text?: string
          note_type?: string | null
          scenario_id?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      missions: {
        Row: {
          active_convoys: number | null
          created_at: string | null
          fulfillment_pct: number | null
          id: string
          is_archived: boolean | null
          is_favourite: boolean | null
          population_served: number | null
          reroutes_executed: number | null
          scenario_id: string
          sim_time_label: string
          snapshot_json: NonNullable<Json>
          title: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active_convoys?: number | null
          created_at?: string | null
          fulfillment_pct?: number | null
          id?: string
          is_archived?: boolean | null
          is_favourite?: boolean | null
          population_served?: number | null
          reroutes_executed?: number | null
          scenario_id: string
          sim_time_label: string
          snapshot_json: NonNullable<Json>
          title: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          active_convoys?: number | null
          created_at?: string | null
          fulfillment_pct?: number | null
          id?: string
          is_archived?: boolean | null
          is_favourite?: boolean | null
          population_served?: number | null
          reroutes_executed?: number | null
          scenario_id?: string
          sim_time_label?: string
          snapshot_json?: NonNullable<Json>
          title?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: []
      }
      profiles: {
        Row: {
          agency: string | null
          alert_threshold_hours: number | null
          created_at: string | null
          default_autonomy_mode: string | null
          email: string | null
          experience_level: string | null
          full_name: string
          id: string
          onboarding_completed: boolean | null
          preferred_scenario: string | null
          rank_role: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          agency?: string | null
          alert_threshold_hours?: number | null
          created_at?: string | null
          default_autonomy_mode?: string | null
          email?: string | null
          experience_level?: string | null
          full_name?: string
          id: string
          onboarding_completed?: boolean | null
          preferred_scenario?: string | null
          rank_role?: string
          updated_at?: string | null
        }
        Update: {
          agency?: string | null
          alert_threshold_hours?: number | null
          created_at?: string | null
          default_autonomy_mode?: string | null
          email?: string | null
          experience_level?: string | null
          full_name?: string
          id?: string
          onboarding_completed?: boolean | null
          preferred_scenario?: string | null
          rank_role?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      relief_orders: {
        Row: {
          assigned_depot: string | null
          assigned_vehicle: string | null
          created_at: string | null
          eta_minutes: number | null
          external_order_id: string
          hub_name: string
          id: string
          mission_id: string | null
          priority: string
          quantity: number
          reasoning: string | null
          safety_score: number | null
          status: string
          supply_type: string
          updated_at: string | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          assigned_depot?: string | null
          assigned_vehicle?: string | null
          created_at?: string | null
          eta_minutes?: number | null
          external_order_id: string
          hub_name: string
          id?: string
          mission_id?: string | null
          priority: string
          quantity: number
          reasoning?: string | null
          safety_score?: number | null
          status?: string
          supply_type: string
          updated_at?: string | null
          user_id: string
        }
        Update: {
          assigned_depot?: string | null
          assigned_vehicle?: string | null
          created_at?: string | null
          eta_minutes?: number | null
          external_order_id?: string
          hub_name?: string
          id?: string
          mission_id?: string | null
          priority?: string
          quantity?: number
          reasoning?: string | null
          safety_score?: number | null
          status?: string
          supply_type?: string
          updated_at?: string | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "relief_orders_mission_id_fkey"
            columns: ["mission_id"]
            isOneToOne: false
            referencedRelation: "missions"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      admin_set_commander_rank: {
        Args: { p_new_rank: string; p_target_email: string }
        Returns: Json
      }
      is_admin_commander: { Args: { p_uid?: string }; Returns: boolean }
      redeem_demo_access_code: { Args: { p_code_hash: string }; Returns: Json }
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
