<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Which teacher gave a file or a link; empty when the office did. */
return new class extends Migration
{
    public function up(): void
    {
        foreach (['repo_items', 'repo_versions'] as $name) {
            Schema::table($name, fn (Blueprint $table) => $table->unsignedBigInteger('teacher_id')->nullable());
        }
    }

    public function down(): void
    {
        foreach (['repo_items', 'repo_versions'] as $name) {
            Schema::table($name, fn (Blueprint $table) => $table->dropColumn('teacher_id'));
        }
    }
};
