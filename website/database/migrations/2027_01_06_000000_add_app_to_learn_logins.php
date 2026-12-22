<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('learn_logins', fn (Blueprint $table) => $table->boolean('is_app')->default(false));
    }

    public function down(): void
    {
        Schema::table('learn_logins', fn (Blueprint $table) => $table->dropColumn('is_app'));
    }
};
