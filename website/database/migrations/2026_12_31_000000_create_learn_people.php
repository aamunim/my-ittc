<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // The batches trainees are in, as MY ITTC names them.
        Schema::create('learn_batches', function (Blueprint $table) {
            $table->id();
            $table->string('course', 150)->default('');
            $table->string('name', 150)->default('');
            $table->timestamps();
            $table->unique(['course', 'name']);
        });
        // Trainees: a copy of what the LMS needs to know from MY ITTC, and what only the LMS keeps.
        Schema::create('learn_students', function (Blueprint $table) {
            $table->id();
            $table->uuid('ittc_id')->unique();
            $table->string('code', 40)->index();
            $table->string('name', 200);
            $table->foreignId('batch_id')->nullable()->constrained('learn_batches')->nullOnDelete();
            $table->boolean('is_active')->default(true);
            $table->unsignedInteger('overdue')->default(0);
            $table->date('overdue_since')->nullable();
            $table->boolean('is_exempt')->default(false);
            $table->timestamp('fees_at')->nullable();
            $table->timestamp('seen_at')->nullable();
            $table->timestamps();
        });
        // A trainee's sign-in with MY ITTC. Here and not in the session, where two pages opened at
        // once would write over each other's tokens.
        Schema::create('learn_logins', function (Blueprint $table) {
            $table->id();
            $table->foreignId('student_id')->constrained('learn_students')->cascadeOnDelete();
            $table->text('access_token');
            $table->text('refresh_token');
            $table->timestamp('expires_at')->nullable();
            $table->timestamp('checked_at')->nullable()->index();
            $table->timestamps();
        });
        Schema::create('learn_teachers', function (Blueprint $table) {
            $table->id();
            $table->string('name', 200);
            $table->string('name_en', 200)->nullable();
            $table->string('phone', 11)->unique();
            $table->string('password');
            $table->boolean('must_change')->default(true);
            $table->boolean('is_active')->default(true);
            $table->timestamp('seen_at')->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('learn_teachers');
        Schema::dropIfExists('learn_logins');
        Schema::dropIfExists('learn_students');
        Schema::dropIfExists('learn_batches');
    }
};
