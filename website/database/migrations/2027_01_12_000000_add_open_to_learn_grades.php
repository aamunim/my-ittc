<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Published marks are locked; this is when the office opened them for a change.
        Schema::table('learn_grades', fn (Blueprint $table) => $table->dateTime('opened_at')->nullable());
    }

    public function down(): void
    {
        Schema::table('learn_grades', fn (Blueprint $table) => $table->dropColumn('opened_at'));
    }
};
