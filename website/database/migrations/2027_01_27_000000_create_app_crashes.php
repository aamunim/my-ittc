<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/** Crashes of the MY ITTC app: the same one on the same version is one row. */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('app_crashes', function (Blueprint $table) {
            $table->id();
            $table->char('code', 40)->unique();
            $table->string('version', 40);
            $table->string('android', 20);
            $table->string('phone', 80);
            $table->text('trace');
            $table->unsignedInteger('times')->default(1);
            $table->timestamps();
            $table->index('updated_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('app_crashes');
    }
};
