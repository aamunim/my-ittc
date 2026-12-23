<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('learn_faqs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('subject_id')->nullable()->constrained('learn_subjects')->cascadeOnDelete(); // none: about everything
            $table->string('title', 300);
            $table->string('title_en', 300)->nullable();
            $table->text('body');
            $table->text('body_en')->nullable();
            $table->unsignedInteger('position')->default(0);
            $table->boolean('is_published')->default(true);
            $table->timestamps();
        });
        // What was deleted in the LMS, with all that went with it, for thirty days.
        Schema::create('learn_bin', function (Blueprint $table) {
            $table->id();
            $table->string('kind', 20);
            $table->string('root', 60)->index(); // "learn_lessons:12"
            $table->string('title', 300);
            $table->string('place', 300)->nullable();
            $table->longText('rows'); // {table: [row]}
            $table->longText('freed'); // [[table, column, id, [ids]]]: what stood under it and stays
            $table->longText('files'); // ids in learn_files, kept until it is deleted for good
            $table->string('by');
            $table->timestamp('created_at')->index();
        });
        Schema::table('learn_answers', fn (Blueprint $table) => $table->boolean('is_office')->default(false));
        Schema::table('activities', fn (Blueprint $table) => $table->boolean('is_lms')->default(false)->index());
    }

    public function down(): void
    {
        Schema::table('activities', function (Blueprint $table) {
            $table->dropIndex(['is_lms']);
            $table->dropColumn('is_lms');
        });
        Schema::table('learn_answers', fn (Blueprint $table) => $table->dropColumn('is_office'));
        Schema::dropIfExists('learn_bin');
        Schema::dropIfExists('learn_faqs');
    }
};
