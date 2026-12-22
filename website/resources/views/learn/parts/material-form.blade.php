{{-- What a material is: for staff, and for teachers. --}}
@php $m = $material; $what = old('what', in_array($m->kind, ['note', 'link']) ? $m->kind : 'file'); @endphp
<label class="fld"><span>{{ __('What kind') }}</span>
    <select name="what" data-kind>@foreach (['file' => __('A file: PDF, PowerPoint, Word, picture or audio'), 'note' => __('A note written here'), 'link' => __('A link to another site')] as $key => $label)<option value="{{ $key }}" @selected($what === $key)>{{ $label }}</option>@endforeach</select></label>
<label class="fld drop" data-for="file"><x-icon name="file"/><b data-names>{{ __('Drop files here, or choose them') }}</b><input type="file" name="files[]" @unless ($m->exists) multiple @endunless accept=".pdf,.ppt,.pptx,.doc,.docx,.xls,.xlsx,.jpg,.jpeg,.png,.webp,.mp3,.m4a,.ogg,.wav">
    <small>{{ $m->file || $m->source ? __('Now: :name. Choose another only to replace it.', ['name' => ($m->source ?? $m->file)->name.'.'.($m->source ?? $m->file)->ext]) : __('Up to 20 files together, 24 MB in all.') }}</small></label>
<label class="fld" data-for="file"><span>{{ __('PDF copy of a PowerPoint or Word file') }}</span><input type="file" name="pdf" accept=".pdf"><small>{{ $m->source && $m->file ? __('A PDF copy is there.') : __('With it the file can be read on the page. In PowerPoint: File, Save as, PDF.') }}</small></label>
<label class="fld" data-for="link"><span>{{ __('Link') }}</span><input name="link" value="{{ old('link', $m->link) }}" placeholder="https://" maxlength="500"></label>
<label class="fld" data-for="note"><span>{{ __('Note') }}</span><textarea name="body" rows="14" maxlength="60000">{{ old('body', $m->body) }}</textarea><small>{{ __('Lines that begin with a dash (-) become a list.') }}</small></label>
<label class="fld"><span>{{ __('Title in Bangla') }}</span><input name="title" value="{{ old('title', $m->title) }}" maxlength="200"><small data-for="file">{{ __('Empty: the name of the file. With several files each gets its own name.') }}</small></label>
<label class="fld"><span>{{ __('Title in English') }}</span><input name="title_en" value="{{ old('title_en', $m->title_en) }}" maxlength="200"></label>
<label class="ck check" data-for="file"><input type="checkbox" name="is_downloadable" value="1" @checked(old('what') ? old('is_downloadable') : $m->is_downloadable)><span>{{ __('Trainees may download it') }}</span></label>
