<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // "Completed" in MY ITTC: the LMS stays open to them, but no class or work waits for them.
        Schema::table('learn_students', function (Blueprint $table) {
            $table->boolean('is_finished')->default(false)->after('is_active');
        });
    }

    public function down(): void
    {
        Schema::table('learn_students', function (Blueprint $table) {
            $table->dropColumn('is_finished');
        });
    }
};
