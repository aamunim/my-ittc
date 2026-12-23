<form method="post" action="{{ route('staff.repo.add', $subject) }}" enctype="multipart/form-data">@csrf
    <div class="field"><label for="titles">{{ __('One class on each line') }}</label><textarea id="titles" name="titles" rows="6" placeholder="{{ __('What educational psychology is') }}&#10;{{ __('Growth and development') }}">{{ old('titles') }}</textarea><p class="hint">{{ __('Cells copied from Excel can be pasted here too: the title, and beside it what is covered.') }}</p></div>
    <div class="field"><label for="sheet">{{ __('Or an Excel file') }}</label><input id="sheet" type="file" name="file" accept=".xlsx,.csv,.txt"></div>
    <div class="field"><label for="many">{{ __('Or only how many, without titles') }}</label><input id="many" name="count" type="number" min="1" max="{{ App\Models\Repo\Lecture::MOST }}" value="{{ old('count') }}"></div>
    <button class="btn">{{ __('Add') }}</button>
</form>
