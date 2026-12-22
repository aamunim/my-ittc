<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // "subject" is what it belongs to: notice-12, settings, section-about.
        Schema::create('versions', function (Blueprint $table) {
            $table->id();
            $table->string('subject', 60)->index();
            $table->longText('data');
            $table->text('changed');
            $table->string('staff_name');
            $table->timestamp('created_at')->nullable();
        });
        Schema::create('drafts', function (Blueprint $table) {
            $table->id();
            $table->uuid('staff_id');
            $table->string('subject', 60);
            $table->longText('data');
            $table->timestamps();
            $table->unique(['staff_id', 'subject']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('drafts');
        Schema::dropIfExists('versions');
    }
};
