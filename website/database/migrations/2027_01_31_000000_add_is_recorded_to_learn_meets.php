<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Its recording is made by Google Meet and given to the trainees.
        Schema::table('learn_meets', fn (Blueprint $table) => $table->boolean('is_recorded')->default(false));
    }

    public function down(): void
    {
        Schema::table('learn_meets', fn (Blueprint $table) => $table->dropColumn('is_recorded'));
    }
};
